import { utcToLocal } from "@kos/core";
import { and, asc, desc, eq, sql } from "@kos/db";
import { contacts, customers, type organizations, sentEmails } from "@kos/db/schema";
import { audit } from "./audit";
import { db } from "./db";
import { handoverPdf } from "./handover-document";
import { kindLabel } from "./handover-labels";
import type { Handover } from "./handovers";
import { formatDate } from "./invoices";
import { loadSmtp, sendMail } from "./mail";

type Organization = typeof organizations.$inferSelect;

/** Größere Mails lehnen viele Postfächer ab; ein Protokoll mit 30 Fotos bleibt meist deutlich darunter. */
const MAX_BYTES = 15 * 1024 * 1024;

/** Mailadresse des Kunden, sonst die des ersten Ansprechpartners mit Adresse */
export async function customerMailAddress(organizationId: string, customerId: string): Promise<string | null> {
  const [c] = await db.select({ email: customers.email }).from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.organizationId, organizationId)));
  if (c?.email?.trim()) return c.email.trim();
  const [p] = await db.select({ email: contacts.email }).from(contacts)
    .where(and(eq(contacts.customerId, customerId), eq(contacts.organizationId, organizationId), sql`coalesce(${contacts.email}, '') <> ''`))
    .orderBy(asc(contacts.createdAt)).limit(1);
  return p?.email?.trim() || null;
}

/** Betreff und Text der Mail mit dem Protokoll */
export function handoverMailText(org: Organization, h: Handover): { subject: string; body: string } {
  const l = utcToLocal(h.at);
  const what = h.kind === "pickup" ? "Abholung" : "Übergabe";
  const vehicle = [h.vehicle, h.licensePlate].filter(Boolean).join(", ");
  const signature = ["Mit freundlichen Grüßen", org.ownerName ?? org.name, ...(org.ownerName ? [org.name] : []), ...(org.phone ? [`Tel. ${org.phone}`] : [])].join("\n");
  return {
    subject: `Protokoll ${kindLabel(h.kind)}${h.licensePlate ? ` ${h.licensePlate}` : ""} vom ${formatDate(l.date)} – ${org.name}`,
    body: `Sehr geehrte Damen und Herren,\n\nanbei erhalten Sie das Protokoll zur ${what}${vehicle ? ` des Fahrzeugs ${vehicle}` : ""} am ${formatDate(l.date)} um ${l.time} Uhr${h.place ? ` (${h.place})` : ""}, mit Fotos und Unterschriften.\n\n${signature}`,
  };
}

/** Schickt das PDF eines abgeschlossenen Protokolls und vermerkt den Versand. */
export async function deliverHandoverMail(organization: Organization, userId: string, h: Handover, mail: { to: string; subject: string; body: string }): Promise<{ ok: true } | { error: string }> {
  if (!h.completedAt) return { error: "Nur abgeschlossene Protokolle können verschickt werden." };
  const smtp = await loadSmtp(organization.id);
  if (!smtp) return { error: "Richte zuerst den E-Mail-Versand ein (Einstellungen → E-Mail)." };
  const pdf = await handoverPdf(organization, h.jobId, h.kind);
  if (!pdf) return { error: "Das PDF ließ sich nicht erstellen." };
  if (pdf.bytes.length > MAX_BYTES) {
    return { error: `Das PDF ist mit ${Math.ceil(pdf.bytes.length / 1024 / 1024)} MB zu groß für eine E-Mail. Lade es herunter und schick es auf anderem Weg.` };
  }
  const r = await sendMail(smtp, {
    to: mail.to, subject: mail.subject, text: mail.body,
    attachments: [{ filename: pdf.filename, content: Buffer.from(pdf.bytes), contentType: "application/pdf" }],
  });
  if (!r.ok) return { error: r.error };
  await db.transaction(async (tx) => {
    const [log] = await tx.insert(sentEmails).values({
      organizationId: organization.id, handoverId: h.id, toAddress: mail.to, subject: mail.subject, body: mail.body,
      attachments: [pdf.filename], messageId: r.messageId, sentBy: userId,
    }).returning();
    await audit(tx, { organizationId: organization.id, userId, action: "send", entity: "email", entityId: log!.id, after: { ...log, body: undefined } });
  });
  return { ok: true };
}

/** Bisher verschickte Mails zu einem Protokoll, neueste zuerst */
export async function handoverMails(organizationId: string, handoverId: string) {
  return db.select({ to: sentEmails.toAddress, at: sentEmails.sentAt }).from(sentEmails)
    .where(and(eq(sentEmails.organizationId, organizationId), eq(sentEmails.handoverId, handoverId)))
    .orderBy(desc(sentEmails.sentAt));
}
