"use server";
import { buildXRechnungCII, xrechnungIssues } from "@kos/core";
import { and, asc, eq, inArray } from "@kos/db";
import { documents, dunningNotices, files, sentEmails } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { documentPdf, dunningPdf } from "@/lib/document-pdf";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { isUuid } from "@/lib/ids";
import { completedHandovers, handoverPdf } from "@/lib/handover-document";
import { loadDocument, toOutgoingEInvoice } from "@/lib/invoices";
import { loadSmtp, type OutgoingMail, sendMail } from "@/lib/mail";
import { documentMail } from "@/lib/mail-templates";
import { requireOrganization } from "@/lib/session";
import { finalizeInvoice, finalizeQuote } from "./actions";

const mailInput = z.object({
  to: z.email("Bitte eine gültige E-Mail-Adresse eingeben"),
  subject: z.string().trim().min(1, "Betreff fehlt").max(200, "Betreff ist zu lang").refine((v) => !/[\r\n]/.test(v), "Betreff darf keinen Zeilenumbruch enthalten"),
  body: z.string().trim().min(1, "Text fehlt").max(10_000, "Text ist zu lang"),
  what: z.string(),
  attachXml: z.string().optional().transform((v) => v === "on"),
  attachReceipts: z.string().optional().transform((v) => v === "on"),
  attachProtocols: z.string().optional().transform((v) => v === "on"),
});

/** Höchstens so viel Belege und Protokolle hängen an einer Rechnung; größere Mails lehnen viele Postfächer ab. */
const ATTACHMENTS_MAX_BYTES = 15 * 1024 * 1024;

/** Verschickt Rechnung, Angebot, Storno oder eine Mahnung als PDF per E-Mail. */
export async function sendDocumentMail(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = mailInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const m = parsed.data;

  const smtp = await loadSmtp(organization.id);
  if (!smtp) return { error: "Richte zuerst den E-Mail-Versand ein (Einstellungen → E-Mail).", values: raw };
  const data = await loadDocument(organization.id, id);
  if (!data || data.doc.status === "draft" || !data.doc.number) return { error: "Nur festgeschriebene Belege können verschickt werden.", values: raw };
  const { doc } = data;

  const attachments: NonNullable<OutgoingMail["attachments"]> = [];
  let notice: typeof dunningNotices.$inferSelect | undefined;
  if (m.what === "document") {
    const pdf = await documentPdf(organization, data);
    attachments.push({ filename: pdf.filename, content: Buffer.from(pdf.bytes), contentType: "application/pdf" });
    if (m.attachXml && doc.kind !== "quote") {
      const inv = toOutgoingEInvoice(doc, data.lines, data.customer);
      if (xrechnungIssues(inv).length === 0) attachments.push({ filename: `XRechnung-${doc.number}.xml`, content: buildXRechnungCII(inv), contentType: "application/xml" });
    }
    // Belege der weiterberechneten Ausgaben (z. B. Bahnticket der Rückfahrt) als Nachweis für den Kunden
    const position = new Map(data.lines.filter((l) => l.expenseId).map((l) => [l.expenseId!, l.position]));
    if (m.attachReceipts && doc.kind === "invoice" && position.size > 0) {
      const receipts = await db.select({ name: files.name, mimeType: files.mimeType, content: files.content, expenseId: files.expenseId }).from(files)
        .where(and(eq(files.organizationId, organization.id), inArray(files.expenseId, [...position.keys()])))
        .orderBy(asc(files.createdAt));
      for (const r of receipts) {
        if (r.content) attachments.push({ filename: `Beleg-Pos${position.get(r.expenseId!)}-${r.name}`, content: Buffer.from(r.content), contentType: r.mimeType });
      }
    }
    // Übergabeprotokolle der abgerechneten Überführungen (Nachweis für Zustand und Übergabe)
    const jobPosition = new Map(data.lines.filter((l) => l.jobId).map((l) => [l.jobId!, l.position]));
    if (m.attachProtocols && doc.kind === "invoice" && jobPosition.size > 0) {
      for (const p of await completedHandovers(organization.id, [...jobPosition.keys()])) {
        const pdf = await handoverPdf(organization, p.jobId, p.kind, `Pos${jobPosition.get(p.jobId)}`);
        if (pdf) attachments.push({ filename: pdf.filename, content: Buffer.from(pdf.bytes), contentType: "application/pdf" });
      }
    }
    const extra = attachments.slice(1).reduce((sum, a) => sum + (typeof a.content === "string" ? Buffer.byteLength(a.content) : a.content.length), 0);
    if (extra > ATTACHMENTS_MAX_BYTES) {
      return {
        error: `Belege und Protokolle sind zusammen ${Math.ceil(extra / 1024 / 1024)} MB groß, zu viel für eine E-Mail. Nimm das Häkchen bei den Belegen oder Protokollen heraus und schick sie getrennt.`,
        values: raw,
      };
    }
  } else if (isUuid(m.what)) {
    [notice] = await db.select().from(dunningNotices)
      .where(and(eq(dunningNotices.id, m.what), eq(dunningNotices.documentId, id), eq(dunningNotices.organizationId, organization.id)));
    if (!notice) return { error: "Mahnung nicht gefunden.", values: raw };
    const pdf = await dunningPdf(data, notice);
    attachments.push({ filename: pdf.filename, content: Buffer.from(pdf.bytes), contentType: "application/pdf" });
  } else {
    return { error: "Unbekannter Anhang.", values: raw };
  }

  const r = await sendMail(smtp, { to: m.to, subject: m.subject, text: m.body, attachments });
  if (!r.ok) return { error: r.error, values: raw };

  await db.transaction(async (tx) => {
    const [log] = await tx.insert(sentEmails).values({
      organizationId: organization.id, documentId: id, dunningNoticeId: notice?.id ?? null, toAddress: m.to,
      subject: m.subject, body: m.body, attachments: attachments.map((a) => a.filename), messageId: r.messageId, sentBy: user.id,
    }).returning();
    if (notice) await tx.update(dunningNotices).set({ sentAt: new Date() }).where(eq(dunningNotices.id, notice.id));
    else await tx.update(documents).set({ status: "sent", updatedAt: new Date() }).where(and(eq(documents.id, id), eq(documents.status, "finalized")));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "send", entity: "email", entityId: log!.id, after: { ...log, body: undefined } });
  });
  revalidatePath(`/rechnungen/${id}`);
  revalidatePath(`/angebote/${id}`);
  revalidatePath("/rechnungen");
  revalidatePath("/angebote");
  return { ok: Date.now(), message: `${notice ? `Mahnung zu ${doc.number}` : doc.number} an ${m.to} gesendet` };
}

const sendInput = mailInput.pick({ to: true, subject: true });

/**
 * „Festschreiben und senden“ aus dem Editor: schreibt den Entwurf fest und schickt ihn gleich per E-Mail.
 * Ohne send=1 nur festschreiben (Rechnung geht per Post). Der Betreff nennt die vorab angezeigte Nummer (preview);
 * hat ein anderes Fenster sie inzwischen vergeben, wird sie durch die echte ersetzt. Den Text liefert die Vorlage.
 */
export async function finalizeAndSend(id: string, preview: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { organization } = await requireOrganization();
  const raw = formObject(form);
  const send = raw.send === "1";
  // Erst alles prüfen, was den Versand verhindern würde: festgeschrieben ist endgültig.
  if (send) {
    const parsed = sendInput.safeParse(raw);
    if (!parsed.success) return toFieldErrors(parsed.error, raw);
    if (!(await loadSmtp(organization.id))) return { error: "Richte zuerst den E-Mail-Versand ein (Einstellungen → E-Mail).", values: raw };
  }
  const before = await loadDocument(organization.id, id);
  if (!before) return { error: "Beleg nicht gefunden.", values: raw };
  const quote = before.doc.kind === "quote";
  const base = quote ? "/angebote" : "/rechnungen";
  const fin = await (quote ? finalizeQuote : finalizeInvoice)(id, undefined);
  if (fin?.error) return { ...fin, values: raw };
  if (!send) redirect(`${base}/${id}?festgeschrieben=1`);

  const data = await loadDocument(organization.id, id);
  const number = data!.doc.number!;
  const subject = preview ? String(raw.subject).replaceAll(preview, number) : String(raw.subject);
  const mail = new FormData();
  mail.set("to", String(raw.to));
  mail.set("subject", subject);
  mail.set("body", documentMail(data!.doc).body);
  mail.set("what", "document");
  mail.set("attachXml", data!.customer.einvoiceFormat === "xrechnung" ? "on" : "");
  mail.set("attachReceipts", "on");
  mail.set("attachProtocols", "on");
  const sent = await sendDocumentMail(id, undefined, mail);
  redirect(`${base}/${id}?${sent?.ok ? "gesendet=1" : "nicht-gesendet=1"}`);
}
