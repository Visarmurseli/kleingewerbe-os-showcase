/**
 * Monatsabschluss: Monate als "JJJJ-MM", erster und letzter Tag, welche Monate noch abzuschließen sind.
 * Reine Datumslogik auf ISO-Datumstexten (JJJJ-MM-TT), ohne Zeitzonen.
 */

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MONTH_NAMES = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

export const isMonth = (s: unknown): s is string => typeof s === "string" && MONTH_RE.test(s);

/** Monat eines Datums, z. B. "2026-11-30" → "2026-11". */
export const monthOf = (date: string): string => date.slice(0, 7);

/** Verschiebt einen Monat um n (auch negativ). */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** Erster und letzter Tag eines Monats (beide einschließlich). */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** "2026-11" → "November 2026". */
export function monthTitle(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/**
 * Monate, die vorbei und noch nicht abgeschlossen sind, ältester zuerst: ab dem Monat des Tätigkeitsbeginns
 * (sonst ab `fallbackStart`) bis zum Vormonat von `today`, höchstens die letzten `limit` Monate.
 */
export function monthsToClose(opts: { today: string; startedOn?: string | null; fallbackStart: string; closed: Iterable<string>; limit?: number }): string[] {
  const closed = new Set(opts.closed);
  const last = addMonths(monthOf(opts.today), -1);
  const limit = opts.limit ?? 12;
  let first = monthOf(opts.startedOn || opts.fallbackStart);
  const earliest = addMonths(last, -(limit - 1));
  if (first < earliest) first = earliest;
  const out: string[] = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) if (!closed.has(m)) out.push(m);
  return out;
}
