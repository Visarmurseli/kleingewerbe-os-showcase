export type NumberSequence = { prefix: string; year: number; next: number; padding?: number };

/** Formatiert eine Belegnummer, z. B. RE-2026-0001. */
export function formatDocumentNumber(seq: NumberSequence): string {
  return `${seq.prefix}-${seq.year}-${String(seq.next).padStart(seq.padding ?? 4, "0")}`;
}

/**
 * Vergibt die nächste Nummer. Beim Jahreswechsel beginnt der Kreis neu bei 1.
 * In der Datenbank muss das in einer Transaktion mit Sperre passieren (lückenlos, GoBD).
 */
export function takeNextNumber(seq: NumberSequence, year: number): { number: string; seq: NumberSequence } {
  const current = seq.year === year ? seq : { ...seq, year, next: 1 };
  return { number: formatDocumentNumber(current), seq: { ...current, next: current.next + 1 } };
}
