/**
 * Steuerkalender für Einzelunternehmer: Abgabe- und Zahlungsfristen beim Finanzamt.
 * Fällt eine Frist auf Wochenende oder Feiertag, gilt der nächste Werktag (§ 108 Abs. 3 AO).
 * Feiertage: bundesweit plus Baden-Württemberg (Sitz der ersten Nutzerin bzw. des ersten Nutzers).
 */

export type TaxDeadline = {
  /** Stabil je Frist, z. B. "est-2026" (für Kalender-UIDs). */
  key: string;
  /** Tatsächlicher Stichtag nach Verschiebung, YYYY-MM-DD. */
  date: string;
  title: string;
  /** Kurz, für die Übersicht. */
  short: string;
  /** Ausführlich, für Kalendereinträge. */
  detail: string;
  kind: "return" | "prepayment";
};

export type TaxDeadlineOptions = {
  /** Zeitraum, für den Fristen gesucht werden (beide einschließlich). */
  from: string;
  to: string;
  /** Tätigkeitsbeginn (YYYY-MM-DD): keine Fristen für Jahre davor, keine Vorauszahlungen vor diesem Tag. */
  businessStartedOn?: string | null;
  taxMode: "kleinunternehmer" | "regel";
  /** Hat das Finanzamt Einkommensteuer-Vorauszahlungen festgesetzt? */
  incomeTaxPrepayments?: boolean;
  /** Hat die Gemeinde Gewerbesteuer-Vorauszahlungen festgesetzt? */
  tradeTaxPrepayments?: boolean;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

/** Ostersonntag (Gauß/Meeus) */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(utc(year, month, day));
}

function addDaysIso(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

const holidayCache = new Map<number, Set<string>>();

/** Gesetzliche Feiertage in Baden-Württemberg (enthält alle bundesweiten). */
export function holidaysBW(year: number): Set<string> {
  let set = holidayCache.get(year);
  if (!set) {
    const easter = easterSunday(year);
    const p = (m: number, d: number) => `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    set = new Set([
      p(1, 1), p(1, 6), addDaysIso(easter, -2), addDaysIso(easter, 1), p(5, 1), addDaysIso(easter, 39),
      addDaysIso(easter, 50), addDaysIso(easter, 60), p(10, 3), p(11, 1), p(12, 25), p(12, 26),
    ]);
    holidayCache.set(year, set);
  }
  return set;
}

/** Nächster Werktag ab dem Datum (das Datum selbst, wenn es schon einer ist). */
export function nextWorkingDay(date: string): string {
  let d = date;
  for (;;) {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6 && !holidaysBW(Number(d.slice(0, 4))).has(d)) return d;
    d = addDaysIso(d, 1);
  }
}

const QUARTER = ["I", "II", "III", "IV"];

export function taxDeadlines(o: TaxDeadlineOptions): TaxDeadline[] {
  const out: TaxDeadline[] = [];
  const fromYear = Number(o.from.slice(0, 4));
  const toYear = Number(o.to.slice(0, 4));
  const first = o.businessStartedOn ? Number(o.businessStartedOn.slice(0, 4)) : -Infinity;
  const startedOn = o.businessStartedOn ?? "0000-00-00";
  const ku = o.taxMode === "kleinunternehmer";

  for (let y = fromYear - 1; y <= toYear; y++) {
    // Steuererklärungen für das Vorjahr y: ohne Steuerberater bis 31. Juli des Folgejahres (§ 149 Abs. 2 AO)
    if (y >= first) {
      out.push({
        key: `erklaerungen-${y}`,
        date: nextWorkingDay(`${y + 1}-07-31`),
        title: `Steuererklärungen ${y} abgeben`,
        short: `Einkommensteuer mit Anlage EÜR über ELSTER${ku ? "" : ", dazu Umsatzsteuer"}`,
        detail: [
          `Einkommensteuer mit Anlage EÜR und Anlage G für ${y} über ELSTER.`,
          ku ? "Umsatzsteuererklärung nur, wenn das Finanzamt sie anfordert (Kleinunternehmer)." : `Umsatzsteuererklärung ${y}.`,
          "Gewerbesteuererklärung nur, wenn der Gewinn über 24.500 € liegt.",
          "Mit Steuerberater gilt eine längere Frist.",
        ].join(" "),
        kind: "return",
      });
    }
    const year = y + 1;
    if (year < first) continue;
    // Einkommensteuer-Vorauszahlungen (§ 37 Abs. 1 EStG)
    if (o.incomeTaxPrepayments) {
      [3, 6, 9, 12].forEach((m, i) => out.push({
        key: `est-vz-${year}-${i + 1}`,
        date: nextWorkingDay(`${year}-${String(m).padStart(2, "0")}-10`),
        title: `Einkommensteuer-Vorauszahlung ${QUARTER[i]}/${year}`,
        short: "Betrag laut Vorauszahlungsbescheid",
        detail: "Betrag laut Vorauszahlungsbescheid des Finanzamts. Bei Lastschrift bucht das Finanzamt selbst ab.",
        kind: "prepayment",
      }));
    }
    // Gewerbesteuer-Vorauszahlungen (§ 19 Abs. 1 GewStG)
    if (o.tradeTaxPrepayments) {
      [2, 5, 8, 11].forEach((m, i) => out.push({
        key: `gewst-vz-${year}-${i + 1}`,
        date: nextWorkingDay(`${year}-${String(m).padStart(2, "0")}-15`),
        title: `Gewerbesteuer-Vorauszahlung ${QUARTER[i]}/${year}`,
        short: "Betrag laut Gewerbesteuerbescheid",
        detail: "Betrag laut Gewerbesteuerbescheid der Gemeinde.",
        kind: "prepayment",
      }));
    }
  }
  return out
    .filter((d) => d.date >= o.from && d.date <= o.to && (d.kind === "return" || d.date >= startedOn)).sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}
