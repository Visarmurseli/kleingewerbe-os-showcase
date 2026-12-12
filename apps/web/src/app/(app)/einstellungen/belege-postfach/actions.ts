"use server";
import { eq } from "@kos/db";
import { mailboxSettings } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { fetchMailbox, testMailbox } from "@/lib/mailbox";
import { open, seal } from "@/lib/secret-box";
import { requireOrganization } from "@/lib/session";
import { plural } from "@/lib/text";
import { mailboxInput } from "./schema";

function refresh() {
  revalidatePath("/einstellungen/belege-postfach");
  revalidatePath("/ausgaben/eingang");
  revalidatePath("/ausgaben");
  revalidatePath("/");
}

const load = async (organizationId: string) =>
  (await db.select().from(mailboxSettings).where(eq(mailboxSettings.organizationId, organizationId)))[0] ?? null;

/** Prüft die Verbindung und speichert erst, wenn Anmeldung und Ordner stimmen. */
export async function saveMailbox(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const values = { ...raw, password: "" };
  const parsed = mailboxInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, values);
  const { password, ...data } = parsed.data;
  const existing = await load(organization.id);
  if (!password && !existing) return { error: "Bitte das Passwort eingeben.", fieldErrors: { password: "Passwort fehlt" }, values };
  const plain = password ?? open(existing!.passwordEnc);
  const problem = await testMailbox(data, plain);
  if (problem) return { error: problem, values };
  const passwordEnc = password ? seal(password) : existing!.passwordEnc;
  // Anderer Server, anderes Konto oder anderer Ordner: von vorn lesen (die letzten 30 Tage).
  const moved = !existing || existing.host !== data.host || existing.username !== data.username || existing.folder !== data.folder;
  await db.transaction(async (tx) => {
    await tx.insert(mailboxSettings).values({ organizationId: organization.id, ...data, passwordEnc, enabled: true })
      .onConflictDoUpdate({
        target: mailboxSettings.organizationId,
        set: { ...data, passwordEnc, enabled: true, lastError: null, updatedAt: new Date(), ...(moved ? { lastUid: null, uidValidity: null, lastCheckedAt: null } : {}) },
      });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: existing ? "update" : "create", entity: "mailbox_settings", after: { ...data, passwordChanged: !!password } });
  });
  const r = await fetchMailbox(organization.id);
  refresh();
  if (r && "error" in r) return { error: r.error, values };
  return { ok: Date.now(), values, message: `Verbindung klappt.${r ? ` ${plural(r.added, "neuer Beleg", "neue Belege")} im Eingang.` : ""}` };
}

export async function fetchNow(_: FormState): Promise<FormState> {
  const { organization } = await requireOrganization();
  const r = await fetchMailbox(organization.id);
  refresh();
  if (!r) return { error: "Gerade läuft schon ein Abruf. Bitte gleich noch einmal versuchen." };
  if ("error" in r) return { error: r.error };
  return { ok: Date.now(), message: r.added ? `${plural(r.added, "neuer Beleg", "neue Belege")} im Eingang.` : "Keine neuen Belege." };
}

export async function setMailboxEnabled(enabled: boolean) {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    await tx.update(mailboxSettings).set({ enabled, updatedAt: new Date() }).where(eq(mailboxSettings.organizationId, organization.id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: enabled ? "enable" : "disable", entity: "mailbox_settings" });
  });
  refresh();
}

export async function deleteMailbox() {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    await tx.delete(mailboxSettings).where(eq(mailboxSettings.organizationId, organization.id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "mailbox_settings" });
  });
  refresh();
}
