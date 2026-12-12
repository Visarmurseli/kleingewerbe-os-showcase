/**
 * EPC-QR-Code („GiroCode“) für SEPA-Überweisungen nach EPC069-12, Version 002.
 * Banking-Apps lesen daraus Empfänger, IBAN, Betrag und Verwendungszweck.
 */

const MAX_CENTS = 99_999_999_999;

export type EpcPayment = {
  /** Name des Zahlungsempfängers, höchstens 70 Zeichen. */
  name: string;
  iban: string;
  bic?: string | null;
  amountCents: number;
  /** Verwendungszweck, z. B. die Rechnungsnummer; höchstens 140 Zeichen. */
  reference: string;
};

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();

/** Inhalt des QR-Codes oder null, wenn keine Überweisung möglich ist (keine IBAN, Betrag 0 oder zu groß). */
export function epcPayload(p: EpcPayment): string | null {
  const iban = p.iban.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return null;
  if (!Number.isInteger(p.amountCents) || p.amountCents <= 0 || p.amountCents > MAX_CENTS) return null;
  const name = [...oneLine(p.name)].slice(0, 70).join("");
  if (!name) return null;
  const bic = (p.bic ?? "").replace(/\s+/g, "").toUpperCase();
  const reference = [...oneLine(p.reference)].slice(0, 140).join("");
  return [
    "BCD", "002", "1", "SCT",
    /^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(bic) ? bic : "",
    name,
    iban,
    `EUR${(p.amountCents / 100).toFixed(2)}`,
    "", "",
    reference,
  ].join("\n");
}
