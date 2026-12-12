/**
 * Erzeugt Beispiel-E-Rechnungen mit genau dem Code, den die App nutzt, damit die CI sie
 * mit einem offiziellen Prüfprogramm (Mustang: veraPDF für PDF/A-3, Schematron für EN 16931/XRechnung) prüfen kann.
 *
 *   pnpm --filter @kos/web einvoice:samples <Zielordner>
 *
 * Braucht keine Datenbank; DATABASE_URL muss nur gesetzt sein, weil lib/db beim Import eine (nie genutzte) Verbindung anlegt.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildFacturXCII, buildXRechnungCII, calculateInvoice, KLEINUNTERNEHMER_HINWEIS, type VatRate, zugferdIssues } from "@kos/core";
import type { documentLines, documents } from "@kos/db/schema";
import { renderInvoicePdf } from "../src/lib/invoice-pdf";
import { type InvoiceSnapshot, toOutgoingEInvoice } from "../src/lib/invoices";

type Doc = typeof documents.$inferSelect;
type Line = typeof documentLines.$inferSelect;
type Mode = "kleinunternehmer" | "regel";

const seller: InvoiceSnapshot["seller"] = {
  name: "Muster Überführungen", ownerName: "Max Muster", street: "Musterstraße 1", postalCode: "71634", city: "Ludwigsburg",
  email: "rechnung@example.com", phone: "+49 7141 123456", website: null, taxNumber: "71/123/45678", vatId: null,
  bankName: "Musterbank", iban: "DE89370400440532013000", bic: "COBADEFFXXX",
};
const buyer: InvoiceSnapshot["buyer"] = {
  name: "Autohaus Süd GmbH", customerNumber: "K-0001", street: "Hauptstraße 2", postalCode: "70173", city: "Stuttgart", country: "DE", vatId: "DE123456789",
};
const customer = { email: "buchhaltung@autohaus.example", leitwegId: null, customerNumber: "K-0001" };

function lineRows(mode: Mode, sign: 1 | -1): Line[] {
  const vat = (r: VatRate) => (mode === "kleinunternehmer" ? 0 : r);
  const raw: { description: string; quantity: number; unit: string; unitPriceNetCents: number; vatRate: number }[] = [
    { description: "Überführung VW Golf\nLB-AB 123, Ludwigsburg nach München", quantity: 1, unit: "Pauschale", unitPriceNetCents: 180_00, vatRate: vat(19) },
    { description: "Fahrtkosten", quantity: 289, unit: "km", unitPriceNetCents: 30, vatRate: vat(19) },
    { description: "Bahnticket Rückfahrt", quantity: 1, unit: "Stk", unitPriceNetCents: 45_90, vatRate: vat(7) },
  ];
  return raw.map((l, i) => ({
    id: `l${i}`, organizationId: "o", documentId: "d", position: i + 1, serviceId: null, jobId: null, expenseId: null,
    ...l, quantity: sign * l.quantity, lineNetCents: sign * Math.round(l.quantity * l.unitPriceNetCents),
  }));
}

function sample(mode: Mode, kind: "invoice" | "cancellation"): { doc: Doc; lines: Line[] } {
  const sign = kind === "cancellation" ? -1 : 1;
  const lines = lineRows(mode, sign);
  const totals = calculateInvoice(
    lines.map((l) => ({ description: l.description, unit: l.unit, quantity: l.quantity, unitPriceNet: l.unitPriceNetCents, vatRate: l.vatRate as VatRate })),
    mode,
  );
  const snapshot: InvoiceSnapshot = {
    seller, buyer, paymentTermDays: 14,
    notes: mode === "kleinunternehmer" ? [KLEINUNTERNEHMER_HINWEIS] : [],
    ...(kind === "cancellation" ? { cancels: { number: "RE-2026-0001", issueDate: "2026-12-05" } } : {}),
  };
  const now = new Date();
  const doc: Doc = {
    id: "d", organizationId: "o", customerId: "c", kind, status: "finalized",
    number: kind === "cancellation" ? "ST-2026-0001" : "RE-2026-0001",
    issueDate: kind === "cancellation" ? "2026-12-08" : "2026-12-05", dueDate: kind === "invoice" ? "2026-12-19" : null,
    serviceFrom: "2026-12-01", serviceTo: "2026-12-03", taxMode: mode,
    netCents: totals.net, vatCents: totals.vat, grossCents: totals.gross,
    snapshot, note: "Vielen Dank für den Auftrag.", referencesDocumentId: null, recurringId: null, finalizedAt: now, createdAt: now, updatedAt: now,
  };
  return { doc, lines };
}

async function main() {
  const dir = path.resolve(process.argv[2] ?? "einvoice-samples");
  await mkdir(dir, { recursive: true });
  const cases = [
    { file: "zugferd-kleinunternehmer", ...sample("kleinunternehmer", "invoice") },
    { file: "zugferd-regelbesteuerung", ...sample("regel", "invoice") },
    { file: "zugferd-storno", ...sample("kleinunternehmer", "cancellation") },
  ];
  for (const c of cases) {
    const inv = toOutgoingEInvoice(c.doc, c.lines, customer);
    const issues = zugferdIssues(inv);
    if (issues.length) throw new Error(`${c.file}: ${issues.join(" ")}`);
    const xml = buildFacturXCII(inv);
    const s = c.doc.snapshot as InvoiceSnapshot;
    const pdf = await renderInvoicePdf({
      kind: c.doc.kind as "invoice" | "cancellation", draft: false, number: c.doc.number, issueDate: c.doc.issueDate, dueDate: c.doc.dueDate,
      serviceFrom: c.doc.serviceFrom, serviceTo: c.doc.serviceTo, netCents: c.doc.netCents, vatCents: c.doc.vatCents,
      grossCents: c.doc.grossCents, note: c.doc.note, snapshot: s, lines: c.lines, facturX: { xml },
    });
    await writeFile(path.join(dir, `${c.file}.pdf`), pdf);
    await writeFile(path.join(dir, `${c.file}.xml`), xml);
  }
  const { doc, lines } = sample("regel", "invoice");
  await writeFile(path.join(dir, "xrechnung-regelbesteuerung.xml"), buildXRechnungCII(toOutgoingEInvoice(doc, lines, { ...customer, leitwegId: "04011000-12345-67" })));
  console.log(`Beispiele in ${dir}`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
