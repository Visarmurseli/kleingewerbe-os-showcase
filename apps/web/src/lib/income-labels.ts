/** Arten von Einnahmen ohne eigene Rechnung. Ohne Datenbank, damit auch das Formular im Browser sie nutzt. */

export type IncomeKind = "self_billing" | "no_invoice" | "other";

export const INCOME_KINDS: Record<IncomeKind, {
  label: string;
  /** Kurz für Listen */
  short: string;
  hint: string;
  /** EÜR-Kategorie: Sonstige Einnahmen zählen nicht zum Umsatz nach § 19 UStG. */
  category: "betriebseinnahmen" | "sonstige_einnahmen";
}> = {
  self_billing: {
    label: "Gutschrift eines Auftraggebers",
    short: "Gutschrift",
    hint: "Dein Auftraggeber rechnet selbst ab und schickt dir die Abrechnung. Du schreibst dafür keine eigene Rechnung.",
    category: "betriebseinnahmen",
  },
  no_invoice: {
    label: "Zahlung ohne Rechnung",
    short: "ohne Rechnung",
    hint: "Zum Beispiel bar oder per PayPal von jemandem, der keine Rechnung braucht.",
    category: "betriebseinnahmen",
  },
  other: {
    label: "Sonstige Einnahme",
    short: "sonstige Einnahme",
    hint: "Zählt nicht zum Umsatz, zum Beispiel Schadensersatz einer Versicherung.",
    category: "sonstige_einnahmen",
  },
};

export const isIncomeKind = (v: unknown): v is IncomeKind => typeof v === "string" && v in INCOME_KINDS;

/** Klingt der Verwendungszweck nach einer Gutschrift? Dann ist das die Vorauswahl beim Erfassen aus dem Kontoauszug. */
export const looksLikeSelfBilling = (purpose: string | null | undefined) => /gutschrift|\bGS[-\s]?\d/i.test(purpose ?? "");

/** Vergleich von Namen: Groß- und Kleinschreibung und Leerzeichen am Rand zählen nicht. */
export const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase("de") === b.trim().toLocaleLowerCase("de");
