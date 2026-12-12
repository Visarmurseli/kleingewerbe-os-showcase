/**
 * Unterlagen des Gewerbes und ihre Aufbewahrungsfristen (§ 147 AO, § 257 HGB, Stand 2025):
 * Bücher, Aufzeichnungen, Jahresabschlüsse 10 Jahre, Buchungsbelege 8 Jahre, Geschäftsbriefe 6 Jahre.
 * Die Frist beginnt mit dem Ende des Kalenderjahres, in dem das Dokument entstanden ist.
 */

export type Retention = { kind: "years"; years: number } | { kind: "forever" } | { kind: "none" };

export const RECORD_CATEGORIES = {
  gewerbe: { label: "Gewerbe & Genehmigungen", hint: "Gewerbeanmeldung, Erlaubnisse, Handwerks- oder IHK-Post. Dauerhaft aufheben.", retention: { kind: "forever" } },
  finanzamt: { label: "Finanzamt & Steuern", hint: "Steuererklärungen, EÜR, Bescheide, Fragebogen zur steuerlichen Erfassung. 10 Jahre, Bescheide besser dauerhaft.", retention: { kind: "years", years: 10 } },
  bank: { label: "Bank & Kontoauszüge", hint: "Kontoauszüge sind Buchungsbelege: 8 Jahre.", retention: { kind: "years", years: 8 } },
  belege: { label: "Belege & Rechnungen", hint: "Rechnungen und Quittungen, die nicht als Ausgabe erfasst sind: 8 Jahre.", retention: { kind: "years", years: 8 } },
  vertraege: { label: "Verträge", hint: "6 Jahre, gerechnet ab Vertragsende. Trage das Enddatum als Frist ein, sobald es feststeht.", retention: { kind: "years", years: 6 } },
  versicherungen: { label: "Versicherungen", hint: "Policen und Schriftverkehr: 6 Jahre nach Ende des Vertrags.", retention: { kind: "years", years: 6 } },
  schriftverkehr: { label: "Schriftverkehr", hint: "Geschäftsbriefe und E-Mails mit Kunden, Lieferanten und Behörden: 6 Jahre.", retention: { kind: "years", years: 6 } },
  fahrzeug: { label: "Fahrzeug & Führerschein", hint: "Führerschein, Fahrzeugpapiere, Leasing. Ein Fahrtenbuch gehört zu Finanzamt & Steuern (10 Jahre).", retention: { kind: "none" } },
  sonstiges: { label: "Sonstiges", hint: "Keine gesetzliche Frist hinterlegt.", retention: { kind: "none" } },
} as const satisfies Record<string, { label: string; hint: string; retention: Retention }>;

export type RecordCategory = keyof typeof RECORD_CATEGORIES;
export const RECORD_CATEGORY_KEYS = Object.keys(RECORD_CATEGORIES) as RecordCategory[];

/** Standard-Frist für eine Kategorie: 31.12. des Entstehungsjahres plus N Jahre. */
export function defaultRetention(category: RecordCategory, documentDate: string): { retainUntil: string | null; keepForever: boolean } {
  const r: Retention = RECORD_CATEGORIES[category].retention;
  if (r.kind === "forever") return { retainUntil: null, keepForever: true };
  if (r.kind === "none") return { retainUntil: null, keepForever: false };
  const year = Number(documentDate.slice(0, 4));
  return { retainUntil: `${year + r.years}-12-31`, keepForever: false };
}

/** Darf die Unterlage gelöscht werden? */
export function mayDelete(r: { retainUntil: string | null; keepForever: boolean }, today: string): boolean {
  if (r.keepForever) return false;
  return !r.retainUntil || r.retainUntil < today;
}
