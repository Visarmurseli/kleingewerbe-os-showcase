import { epcPayload, formatEuro, formatIban } from "@kos/core";
import { formatDate } from "./format-date";
import type { InvoiceSnapshot } from "./invoices";

/*
 * Texte eines Dokuments (Rechnung, Angebot, Storno, Mahnung), die das PDF und die HTML-Vorschau gleich zeigen.
 * Eine Quelle für beide, damit die Vorschau nie etwas anderes sagt als das PDF.
 */

export type DocumentInput = {
  kind: "invoice" | "cancellation" | "quote" | "credit_note" | "dunning";
  /** Nur bei Mahnungen: Stufe und Bezug auf die Rechnung. */
  dunning?: { level: number; levelName: string; invoiceNumber: string; invoiceDate: string | null; invoiceDue: string | null; grossCents: number; paidCents: number };
  draft: boolean;
  number: string | null;
  issueDate: string | null;
  dueDate: string | null;
  serviceFrom: string | null;
  serviceTo: string | null;
  netCents: number;
  vatCents: number;
  grossCents: number;
  note: string | null;
  snapshot: InvoiceSnapshot;
  lines: { position: number; description: string; quantity: number; unit: string; unitPriceNetCents: number; vatRate: number; lineNetCents: number }[];
};

type Seller = InvoiceSnapshot["seller"];

export function documentTitle(input: DocumentInput) {
  return input.dunning?.levelName
    ?? (input.kind === "cancellation" ? "Stornorechnung" : input.kind === "quote" ? "Angebot" : "Rechnung");
}

/** Überschrift über den Positionen, z. B. „Rechnung RE-2026-0001“ */
export function documentHeading(input: DocumentInput) {
  const title = documentTitle(input);
  return input.dunning ? title : `${title} ${input.number ?? ""}`.trim();
}

/** Rücksendeangabe über der Anschrift */
export const senderLine = (seller: Seller) =>
  [seller.name, seller.street, [seller.postalCode, seller.city].filter(Boolean).join(" ")].filter(Boolean).join(" · ");

export const buyerLines = (b: InvoiceSnapshot["buyer"]) =>
  [b.name, b.street, [b.postalCode, b.city].filter(Boolean).join(" "), b.country && b.country !== "DE" ? b.country : null]
    .filter((x): x is string => Boolean(x));

/** Infoblock rechts neben der Anschrift: Nummer, Datum, Kunden-Nr., Leistungszeitraum */
export function infoRows(input: DocumentInput): [string, string][] {
  const isQuote = input.kind === "quote";
  const b = input.snapshot.buyer;
  const info: [string, string][] = input.dunning
    ? [["Datum", formatDate(input.issueDate)], ["Rechnungs-Nr.", input.dunning.invoiceNumber]]
    : [
        [input.kind === "cancellation" ? "Storno-Nr." : isQuote ? "Angebots-Nr." : "Rechnungs-Nr.", input.number ?? "Entwurf"],
        [isQuote ? "Angebotsdatum" : "Rechnungsdatum", input.issueDate ? formatDate(input.issueDate) : "beim Festschreiben"],
      ];
  if (isQuote && input.dueDate) info.push(["Gültig bis", formatDate(input.dueDate)]);
  if (b.customerNumber) info.push(["Kunden-Nr.", b.customerNumber]);
  if (input.serviceFrom && !input.dunning) {
    const range = input.serviceTo && input.serviceTo !== input.serviceFrom
      ? `${formatDate(input.serviceFrom)} – ${formatDate(input.serviceTo)}`
      : formatDate(input.serviceFrom);
    info.push([input.serviceTo && input.serviceTo !== input.serviceFrom ? "Leistungszeitraum" : "Leistungsdatum", range]);
  }
  if (b.vatId) info.push(["Ihre USt-IdNr.", b.vatId]);
  return info;
}

/** Anrede (bei Angebot und Mahnung) und Einleitungssatz; Absätze durch \n getrennt */
export function introText(input: DocumentInput) {
  const s = input.snapshot;
  const d = input.dunning;
  const isQuote = input.kind === "quote";
  const intro = d
    ? d.level === 0
      ? `sicher ist es Ihrer Aufmerksamkeit entgangen: Für die Rechnung ${d.invoiceNumber} vom ${formatDate(d.invoiceDate)}, fällig am ${formatDate(d.invoiceDue)}, habe ich noch keinen vollständigen Zahlungseingang festgestellt.`
      : `trotz meiner bisherigen Erinnerung ist die Rechnung ${d.invoiceNumber} vom ${formatDate(d.invoiceDate)}, fällig am ${formatDate(d.invoiceDue)}, noch nicht vollständig bezahlt.`
    : input.kind === "cancellation" && s.cancels
      ? `Hiermit storniere ich die Rechnung ${s.cancels.number} vom ${formatDate(s.cancels.issueDate)} in voller Höhe.`
      : isQuote
        ? "gerne biete ich Ihnen folgende Leistungen an:"
        : "Für meine Leistungen berechne ich Ihnen:";
  const salutation = d || isQuote ? "Sehr geehrte Damen und Herren,\n\n" : "";
  return salutation + intro;
}

/** Steuersatz je Position zeigen (Regelbesteuerung) */
export const showsVat = (input: DocumentInput) => input.vatCents !== 0 || input.lines.some((l) => l.vatRate > 0);

/** Summenblock unter den Positionen: [Bezeichnung, Betrag, hervorgehoben] */
export function sumRows(input: DocumentInput): [string, string, boolean][] {
  const d = input.dunning;
  if (d) {
    return [
      ["Rechnungsbetrag", formatEuro(d.grossCents), false],
      ...(d.paidCents > 0 ? [["bereits bezahlt", `−${formatEuro(d.paidCents)}`, false] as [string, string, boolean]] : []),
      ["Offener Betrag", formatEuro(input.grossCents), true],
    ];
  }
  return showsVat(input)
    ? [
        ["Summe netto", formatEuro(input.netCents), false],
        ["Umsatzsteuer", formatEuro(input.vatCents), false],
        ["Gesamtbetrag", formatEuro(input.grossCents), true],
      ]
    : [["Gesamtbetrag", formatEuro(input.grossCents), true]];
}

/** Bezahl-QR-Code (GiroCode) für Rechnungen und Mahnungen mit IBAN */
export function epcFor(input: DocumentInput): string | null {
  const seller = input.snapshot.seller;
  if (input.draft || !seller.iban || !(input.kind === "invoice" || input.dunning)) return null;
  return epcPayload({
    name: seller.ownerName ? `${seller.name}, Inh. ${seller.ownerName}` : seller.name,
    iban: seller.iban, bic: seller.bic, amountCents: input.grossCents,
    reference: input.dunning ? `${input.dunning.invoiceNumber}` : (input.number ?? ""),
  });
}

/** Hinweise, Zahlungsaufforderung und Freitext nach den Summen */
export function closingParagraphs(input: DocumentInput): string[] {
  const s = input.snapshot;
  const seller = s.seller;
  const d = input.dunning;
  const paragraphs: string[] = d ? [] : [...s.notes];
  if (d) {
    paragraphs.push(
      `Bitte überweisen Sie den offenen Betrag von ${formatEuro(input.grossCents)} bis zum ${formatDate(input.dueDate)}${seller.iban ? " unter Angabe der Rechnungsnummer auf das unten genannte Konto" : ""}.`,
      "Sollten Sie die Zahlung inzwischen veranlasst haben, betrachten Sie dieses Schreiben bitte als gegenstandslos.",
    );
  } else if (input.kind === "quote") {
    // Entwurf: Datum steht erst beim Festschreiben fest (dann 30 Tage, QUOTE_VALID_DAYS)
    const valid = input.dueDate ? `gültig bis zum ${formatDate(input.dueDate)}` : "30 Tage gültig";
    paragraphs.push(`Dieses Angebot ist ${valid}. Ich freue mich auf Ihren Auftrag.`);
  } else if (input.kind === "invoice") {
    const due = input.dueDate ? `bis zum ${formatDate(input.dueDate)}` : `innerhalb von ${s.paymentTermDays} Tagen`;
    paragraphs.push(
      seller.iban
        ? `Bitte überweisen Sie den Betrag ${due} unter Angabe der Rechnungsnummer auf das unten genannte Konto.`
        : `Bitte zahlen Sie den Betrag ${due}.`,
    );
  }
  if (input.note) paragraphs.push(input.note);
  return paragraphs;
}

/** Fußzeile in drei Spalten: Anschrift, Kontakt, Bank und Steuer */
export function footerColumns(seller: Seller): string[][] {
  return [
    [seller.name, seller.ownerName ? `Inhaber: ${seller.ownerName}` : "", seller.street ?? "", [seller.postalCode, seller.city].filter(Boolean).join(" ")],
    [seller.phone ? `Tel. ${seller.phone}` : "", seller.email ?? "", seller.website ?? ""],
    [
      seller.bankName ?? "", seller.iban ? `IBAN ${formatIban(seller.iban)}` : "", seller.bic ? `BIC ${seller.bic}` : "",
      seller.taxNumber ? `Steuernummer ${seller.taxNumber}` : "", seller.vatId ? `USt-IdNr. ${seller.vatId}` : "",
    ],
  ].map((col) => col.filter(Boolean));
}

/** Menge mit Einheit wie im PDF, z. B. „1,5 Std“ */
export const quantityText = (l: DocumentInput["lines"][number]) =>
  `${l.quantity.toLocaleString("de-DE", { maximumFractionDigits: 3 })} ${l.unit}`;
