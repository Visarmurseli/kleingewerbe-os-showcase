import { eq } from "@kos/db";
import { smtpSettings } from "@kos/db/schema";
import { createTransport } from "nodemailer";
import { db } from "./db";
import { open } from "./secret-box";

export type SmtpSettings = typeof smtpSettings.$inferSelect;

export async function loadSmtp(organizationId: string): Promise<SmtpSettings | null> {
  const [row] = await db.select().from(smtpSettings).where(eq(smtpSettings.organizationId, organizationId));
  return row ?? null;
}

export type OutgoingMail = {
  to: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer | string; contentType: string }[];
};

/** Verschickt eine Mail über den SMTP-Zugang der Firma. Fehler kommen als verständlicher Text zurück. */
export async function sendMail(s: SmtpSettings, m: OutgoingMail): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const transport = createTransport({
    host: s.host, port: s.port, secure: s.secure, requireTLS: !s.secure && process.env.SMTP_ALLOW_PLAIN !== "1",
    auth: { user: s.username, pass: open(s.passwordEnc) },
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
  try {
    const info = await transport.sendMail({
      from: s.fromName ? { name: s.fromName, address: s.fromEmail } : s.fromEmail,
      to: m.to,
      bcc: s.bccSelf ? s.fromEmail : undefined,
      subject: m.subject,
      text: m.text,
      attachments: m.attachments,
    });
    return { ok: true, messageId: info.messageId };
  } catch (e) {
    return { ok: false, error: explain(e) };
  } finally {
    transport.close();
  }
}

function explain(e: unknown): string {
  const err = e as { code?: string; responseCode?: number; message?: string };
  if (err.code === "EAUTH") return "Anmeldung beim Mailserver fehlgeschlagen. Benutzername oder Passwort stimmen nicht (bei GMX/Web.de/Gmail ggf. ein App-Passwort nötig).";
  if (err.code === "ETIMEDOUT" || err.code === "ECONNECTION" || err.code === "ESOCKET" || err.code === "EDNS")
    return `Mailserver nicht erreichbar (${err.code}). Bitte Server und Port prüfen.`;
  if (err.responseCode) return `Der Mailserver hat abgelehnt: ${err.message ?? err.responseCode}`;
  return `Versand fehlgeschlagen: ${err.message ?? String(e)}`;
}
