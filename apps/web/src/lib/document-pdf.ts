import { buildFacturXCII, KLEINUNTERNEHMER_HINWEIS, zugferdIssues } from "@kos/core";
import type { dunningNotices, organizations } from "@kos/db/schema";
import type { DocumentInput } from "./document-text";
import { renderInvoicePdf } from "./invoice-pdf";
import { billingAddress, buyerSnapshot, DUNNING_LEVELS, formatDate, type InvoiceSnapshot, type loadDocument, sellerSnapshot, toOutgoingEInvoice } from "./invoices";

type Loaded = NonNullable<Awaited<ReturnType<typeof loadDocument>>>;

/**
 * ZUGFeRD für festgeschriebene Rechnungen und Stornos an Kunden mit Rechnungsformat „ZUGFeRD“ (Standard).
 * null: Format passt nicht (Angebot, Entwurf, XRechnung- oder Nur-PDF-Kunde). reason: warum es noch nicht geht.
 */
export function zugferdFor(data: Loaded): { xml: string } | { reason: string } | null {
  const { doc, customer, lines } = data;
  if (doc.status === "draft" || !doc.number || (doc.kind !== "invoice" && doc.kind !== "cancellation")) return null;
  if (customer.einvoiceFormat !== "zugferd") return null;
  const inv = toOutgoingEInvoice(doc, lines, customer);
  const issues = zugferdIssues(inv);
  if (issues.length) return { reason: issues.join(" ") };
  return { xml: buildFacturXCII(inv) };
}

const label = (kind: string) => (kind === "cancellation" ? "Storno" : kind === "quote" ? "Angebot" : "Rechnung");

/** Inhalt eines Angebots, einer Rechnung oder Stornorechnung für PDF und Vorschau. Entwürfe zeigen die aktuellen Stammdaten. */
export async function documentInput(organization: typeof organizations.$inferSelect, data: Loaded): Promise<DocumentInput> {
  const { doc, customer, lines } = data;
  const draft = doc.status === "draft";
  const snapshot: InvoiceSnapshot = draft
    ? {
        seller: sellerSnapshot(organization),
        buyer: buyerSnapshot(customer, await billingAddress(organization.id, customer.id)),
        notes: organization.taxMode === "kleinunternehmer" ? [KLEINUNTERNEHMER_HINWEIS] : [],
        paymentTermDays: customer.paymentTermDays,
      }
    : (doc.snapshot as InvoiceSnapshot);
  return {
    kind: doc.kind, draft, number: doc.number, issueDate: doc.issueDate, dueDate: doc.dueDate,
    serviceFrom: doc.serviceFrom, serviceTo: doc.serviceTo, netCents: doc.netCents, vatCents: doc.vatCents,
    grossCents: doc.grossCents, note: doc.note, snapshot, lines,
  };
}

/** PDF eines Angebots, einer Rechnung oder Stornorechnung. */
export async function documentPdf(organization: typeof organizations.$inferSelect, data: Loaded) {
  const { doc } = data;
  const zugferd = zugferdFor(data);
  const bytes = await renderInvoicePdf({
    ...(await documentInput(organization, data)),
    facturX: zugferd && "xml" in zugferd ? { xml: zugferd.xml } : undefined,
  });
  const filename = doc.status === "draft" ? `${label(doc.kind)}-Entwurf.pdf` : `${label(doc.kind)}-${doc.number}.pdf`;
  return { bytes, filename };
}

/** PDF einer Zahlungserinnerung oder Mahnung. */
export async function dunningPdf(data: Loaded, n: typeof dunningNotices.$inferSelect) {
  const { doc } = data;
  const levelName = DUNNING_LEVELS[n.level] ?? "Mahnung";
  const bytes = await renderInvoicePdf({
    kind: "dunning", draft: false, number: doc.number, issueDate: n.issuedOn, dueDate: n.dueDate,
    serviceFrom: null, serviceTo: null, netCents: n.openCents, vatCents: 0, grossCents: n.openCents, note: null,
    snapshot: doc.snapshot as InvoiceSnapshot,
    dunning: {
      level: n.level, levelName, invoiceNumber: doc.number!, invoiceDate: doc.issueDate, invoiceDue: doc.dueDate,
      grossCents: doc.grossCents, paidCents: doc.grossCents - n.openCents,
    },
    lines: [{
      position: 1, description: `Rechnung ${doc.number} vom ${formatDate(doc.issueDate)}\nfällig seit ${formatDate(doc.dueDate)}`,
      quantity: 1, unit: "", unitPriceNetCents: n.openCents, vatRate: 0, lineNetCents: n.openCents,
    }],
  });
  return { bytes, filename: `${levelName.replace(/[^\wäöüÄÖÜ]+/g, "-")}-${doc.number}.pdf`, levelName };
}

export function pdfResponse(bytes: Uint8Array, filename: string) {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
