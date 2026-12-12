"use server";
import { eq } from "@kos/db";
import { smtpSettings } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { loadSmtp, sendMail } from "@/lib/mail";
import { seal } from "@/lib/secret-box";
import { requireOrganization } from "@/lib/session";
import { smtpInput } from "./schema";

export async function saveSmtp(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = smtpInput.safeParse(raw);
  const values = { ...raw, password: "", bccSelf: raw.bccSelf === "on" ? "on" : "off" };
  if (!parsed.success) return toFieldErrors(parsed.error, values);
  const { password, ...data } = parsed.data;
  const existing = await loadSmtp(organization.id);
  if (!password && !existing) return { error: "Bitte das Passwort eingeben.", fieldErrors: { password: "Passwort fehlt" }, values };
  const passwordEnc = password ? seal(password) : existing!.passwordEnc;
  await db.transaction(async (tx) => {
    await tx.insert(smtpSettings).values({ organizationId: organization.id, ...data, passwordEnc })
      .onConflictDoUpdate({ target: smtpSettings.organizationId, set: { ...data, passwordEnc, updatedAt: new Date() } });
    // Ohne Passwort ins Audit-Log.
    await audit(tx, { organizationId: organization.id, userId: user.id, action: existing ? "update" : "create", entity: "smtp_settings", after: { ...data, passwordChanged: !!password } });
  });
  revalidatePath("/einstellungen/e-mail");
  return { ok: Date.now(), values };
}

export async function sendTestMail(_: FormState): Promise<FormState> {
  const { organization } = await requireOrganization();
  const s = await loadSmtp(organization.id);
  if (!s) return { error: "Erst die Zugangsdaten speichern." };
  const r = await sendMail({ ...s, bccSelf: false }, {
    to: s.fromEmail,
    subject: "Testmail aus Kleingewerbe OS",
    text: `Hallo,\n\ndiese Testmail zeigt, dass der Versand von Rechnungen für ${organization.name} funktioniert.\n`,
  });
  return r.ok ? { ok: Date.now() } : { error: r.error };
}

export async function deleteSmtp() {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    await tx.delete(smtpSettings).where(eq(smtpSettings.organizationId, organization.id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "smtp_settings" });
  });
  revalidatePath("/einstellungen/e-mail");
}
