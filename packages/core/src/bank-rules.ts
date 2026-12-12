/**
 * "Wie letztes Mal": Aus früheren Zuordnungen lernen, wie ein neuer Kontoumsatz zu erfassen ist.
 * Erkannt wird zuerst an der IBAN der Gegenseite, sonst am Namen. Vorschläge gibt es nur, wenn die
 * letzten Zuordnungen dazu einig sind (Sammel-Empfänger wie PayPal oder Amazon wechseln sonst ständig).
 */

const LEGAL = /\b(gmbh|mbh|ag|se|kg|ohg|ug|haftungsbeschraenkt|e\s?k|e\s?v|co|ltd|limited|inc|sarl|s\s?a\s?r\s?l|bv|nv|deutschland|germany|europe)\b/g;

/** Vergleichbarer Name der Gegenseite: klein, ohne Rechtsform und Satzzeichen. "Telekom Deutschland GmbH" → "telekom". */
export function normalizeParty(name: string | null | undefined): string {
  if (!name) return "";
  return name.toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(LEGAL, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const normalizeIban = (iban: string | null | undefined) => (iban ?? "").replace(/\s+/g, "").toUpperCase();

export type LearnedFrom<T> = { iban: string | null; counterparty: string | null; value: T };

/**
 * Sucht in `history` (neueste zuerst) die Vorlage für einen Umsatz. `same` entscheidet, ob zwei Vorlagen
 * gleichwertig sind (z. B. gleicher Händler und gleiche Kategorie). Es zählen die letzten `window` Treffer.
 */
export function learnFromHistory<T>(
  tx: { counterpartyIban: string | null; counterparty: string | null },
  history: LearnedFrom<T>[],
  same: (a: T, b: T) => boolean,
  window = 3,
): { value: T; by: "iban" | "name"; count: number } | null {
  const pick = (hits: LearnedFrom<T>[], by: "iban" | "name") => {
    if (hits.length === 0) return undefined;
    const recent = hits.slice(0, window);
    if (!recent.every((h) => same(h.value, recent[0]!.value))) return null; // uneinig: lieber nichts vorschlagen
    return { value: recent[0]!.value, by, count: hits.length };
  };
  const iban = normalizeIban(tx.counterpartyIban);
  if (iban) {
    const r = pick(history.filter((h) => normalizeIban(h.iban) === iban), "iban");
    if (r !== undefined) return r;
  }
  const name = normalizeParty(tx.counterparty);
  if (name) {
    const r = pick(history.filter((h) => normalizeParty(h.counterparty) === name), "name");
    if (r !== undefined) return r;
  }
  return null;
}
