"use server";
import { eq } from "@kos/db";
import { routeSettings } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/form";
import { testRouteKey } from "@/lib/routing";
import { seal } from "@/lib/secret-box";
import { requireOrganization } from "@/lib/session";

/** Prüft den Schlüssel mit einer Ortssuche und speichert ihn verschlüsselt. */
export async function saveRouteKey(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const apiKey = String(form.get("apiKey") ?? "").replace(/\s+/g, "");
  if (!apiKey) return { error: "Bitte den Schlüssel einfügen.", fieldErrors: { apiKey: "Schlüssel fehlt" } };
  if (apiKey.length < 20 || apiKey.length > 400) {
    return { error: "Das sieht nicht wie ein Schlüssel von openrouteservice aus.", fieldErrors: { apiKey: "Ungültiger Schlüssel" } };
  }
  const problem = await testRouteKey(apiKey);
  if (problem) return { error: problem, fieldErrors: { apiKey: problem } };
  const fields = { apiKeyEnc: seal(apiKey), apiKeyHint: apiKey.slice(-4), lastError: null };
  await db.transaction(async (tx) => {
    const [before] = await tx.select({ id: routeSettings.id }).from(routeSettings).where(eq(routeSettings.organizationId, organization.id));
    await tx.insert(routeSettings).values({ organizationId: organization.id, ...fields })
      .onConflictDoUpdate({ target: routeSettings.organizationId, set: { ...fields, updatedAt: new Date() } });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: before ? "update" : "create", entity: "route_settings", after: { keyChanged: true } });
  });
  revalidatePath("/einstellungen/strecke");
  return { ok: Date.now(), message: "Der Schlüssel funktioniert. Beim Einsatz kannst du jetzt „Strecke berechnen“ antippen." };
}

/** Löscht den Schlüssel; danach zeigt das Formular nur noch den Link zu Google Maps. */
export async function deleteRouteKey() {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    await tx.update(routeSettings).set({ apiKeyEnc: null, apiKeyHint: null, lastError: null, updatedAt: new Date() })
      .where(eq(routeSettings.organizationId, organization.id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "route_settings" });
  });
  revalidatePath("/einstellungen/strecke");
}
