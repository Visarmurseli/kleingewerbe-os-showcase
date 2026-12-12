import type { Cents } from "./money";
import type { TaxMode } from "./tax";

/** Kleinbetragsrechnung nach § 33 UStDV: bis 250 € brutto reichen vereinfachte Angaben. */
export const KLEINBETRAG_GRENZE: Cents = 250_00;

export type Party = {
  name?: string | null;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
};

export type InvoiceCheckInput = {
  taxMode: TaxMode;
  seller: Party & { taxNumber?: string | null; vatId?: string | null };
  buyer: Party;
  gross: Cents;
  lineCount: number;
  issueDate: string | null;
  serviceFrom?: string | null;
  today: string;
};

export type InvoiceIssue = { field: string; message: string; href?: string };

const filled = (v?: string | null) => Boolean(v && v.trim() !== "");
const hasAddress = (p: Party) => filled(p.street) && filled(p.postalCode) && filled(p.city);

/**
 * Prüft die Pflichtangaben vor dem Festschreiben.
 * Kleinunternehmer: § 34a UStDV, Regelbesteuerung: § 14 Abs. 4 UStG, jeweils mit der Ausnahme für Kleinbeträge.
 * Liefert eine leere Liste, wenn die Rechnung festgeschrieben werden darf.
 */
export function checkInvoice(i: InvoiceCheckInput): InvoiceIssue[] {
  const issues: InvoiceIssue[] = [];
  const kleinbetrag = i.gross > 0 && i.gross <= KLEINBETRAG_GRENZE;

  if (i.lineCount === 0) issues.push({ field: "lines", message: "Die Rechnung hat keine Positionen." });
  if (i.gross <= 0 && i.lineCount > 0) issues.push({ field: "lines", message: "Der Rechnungsbetrag muss größer als 0 € sein." });

  if (!filled(i.seller.name) || !hasAddress(i.seller)) {
    issues.push({ field: "seller", message: "Deine Firmenanschrift ist unvollständig.", href: "/einstellungen/firma" });
  }
  if (!kleinbetrag && !filled(i.seller.taxNumber) && !filled(i.seller.vatId)) {
    issues.push({
      field: "taxNumber",
      message: "Über 250 € muss deine Steuernummer oder USt-IdNr. auf der Rechnung stehen.",
      href: "/einstellungen/firma",
    });
  }
  if (!kleinbetrag && !hasAddress(i.buyer)) {
    issues.push({ field: "buyer", message: "Der Kunde braucht eine vollständige Rechnungsadresse." });
  }
  if (!i.issueDate) issues.push({ field: "issueDate", message: "Bitte ein Rechnungsdatum angeben." });
  else if (i.issueDate > i.today) issues.push({ field: "issueDate", message: "Das Rechnungsdatum darf nicht in der Zukunft liegen." });
  if (i.taxMode === "regel" && !i.serviceFrom) {
    issues.push({ field: "serviceFrom", message: "Bitte das Leistungsdatum angeben." });
  }
  return issues;
}
