"use server";
import { eq } from "@kos/db";
import { receiptAiSettings } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/form";
import { type AiModel, isAiModel, testAiKey } from "@/lib/receipt-recognition";
import { open, seal } from "@/lib/secret-box";
import { requireOrganization } from "@/lib/session";

const load = async (organizationId: string) =>
  (await db.select().from(receiptAiSettings).where(eq(receiptAiSettings.organizationId, organizationId)))[0] ?? null;

/** Speichert Schalter, Modell und Schlüssel. Beim Einschalten wird der Schlüssel vorher geprüft (kostet nichts). */
export async function saveAi(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const enabled = form.get("enabled") === "on";
  const ordersEnabled = form.get("ordersEnabled") === "on";
  const modelRaw = String(form.get("model") ?? "");
  const model: AiModel = isAiModel(modelRaw) ? modelRaw : "claude-haiku-5-5";
  const apiKey = String(form.get("apiKey") ?? "").trim();
  const values = { enabled: enabled ? "on" : "", ordersEnabled: ordersEnabled ? "on" : "", model };
  if (apiKey && !/^sk-ant-[\w-]{20,}$/.test(apiKey)) {
    return { error: "Das sieht nicht wie ein API-Schlüssel von Anthropic aus (beginnt mit sk-ant-).", fieldErrors: { apiKey: "Ungültiger Schlüssel" }, values };
  }
  const existing = await load(organization.id);
  const key = apiKey || (existing?.apiKeyEnc ? open(existing.apiKeyEnc) : "");
  if (enabled && !key) return { error: "Zum Einschalten fehlt der API-Schlüssel.", fieldErrors: { apiKey: "Schlüssel fehlt" }, values };
  if (enabled && (apiKey || !existing?.enabled || existing.model !== model)) {
    const problem = await testAiKey(key, model);
    if (problem) return { error: problem, fieldErrors: { apiKey: problem }, values };
  }
  const keyFields = apiKey ? { apiKeyEnc: seal(apiKey), apiKeyHint: apiKey.slice(-4) } : {};
  await db.transaction(async (tx) => {
    await tx.insert(receiptAiSettings).values({ organizationId: organization.id, enabled, ordersEnabled, model, ...keyFields })
      .onConflictDoUpdate({ target: receiptAiSettings.organizationId, set: { enabled, ordersEnabled, model, ...keyFields, lastError: null, updatedAt: new Date() } });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: existing ? "update" : "create", entity: "receipt_ai_settings", after: { enabled, ordersEnabled, model, keyChanged: !!apiKey } });
  });
  revalidatePath("/einstellungen/belegerkennung");
  return { ok: Date.now(), values, message: enabled ? "KI-Erkennung ist eingeschaltet, der Schlüssel funktioniert." : "Gespeichert. Belege werden nur lokal gelesen." };
}

/** Löscht den Schlüssel und schaltet die KI-Erkennung aus. */
export async function deleteAiKey() {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    await tx.update(receiptAiSettings).set({ enabled: false, apiKeyEnc: null, apiKeyHint: null, updatedAt: new Date() })
      .where(eq(receiptAiSettings.organizationId, organization.id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "receipt_ai_settings" });
  });
  revalidatePath("/einstellungen/belegerkennung");
}
