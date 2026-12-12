/**
 * Fristen-Cockpit: Ablauf- und Kündigungstermine von Versicherungen, Verträgen, Führerschein,
 * Fahrzeug (HU) und Beiträgen. Reine Datumslogik auf ISO-Datumstexten (JJJJ-MM-TT).
 */
import { addDays } from "./time";

export const DEADLINE_KINDS = {
  versicherung: "Versicherung",
  vertrag: "Vertrag oder Abo",
  beitrag: "Beitrag oder Gebühr",
  fahrzeug: "Fahrzeug (HU, Wartung)",
  fuehrerschein: "Führerschein und Ausweise",
  sonstiges: "Sonstiges",
} as const;
export type DeadlineKind = keyof typeof DEADLINE_KINDS;

/** Datum plus n Monate; ein Monatsende bleibt Monatsende (31.01. + 1 = 28./29.02.). */
export function addMonthsToDate(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export type DeadlineInput = {
  /** Ablauf, Fälligkeit oder Vertragsende */
  dueOn: string;
  /** Kündigungsfrist in Monaten vor dueOn (Verträge, Versicherungen); 0 = keine */
  noticeMonths: number;
  /** Wiederholung in Monaten (12 = jährlich); 0 = einmalig */
  repeatMonths: number;
  /** So viele Tage vor dem maßgeblichen Termin erinnern */
  remindDays: number;
};

/** Maßgeblicher Termin: bei Kündigungsfrist der letzte Tag zum Kündigen, sonst die Fälligkeit. */
export function actionDate(d: Pick<DeadlineInput, "dueOn" | "noticeMonths">): string {
  return d.noticeMonths > 0 ? addMonthsToDate(d.dueOn, -d.noticeMonths) : d.dueOn;
}

/** Nächste Fälligkeit nach dem Erledigen: bei Wiederholung um den Zeitraum weiter, bis sie nach `today` liegt. */
export function nextDue(d: Pick<DeadlineInput, "dueOn" | "repeatMonths">, today: string): string | null {
  if (d.repeatMonths <= 0) return null;
  let next = addMonthsToDate(d.dueOn, d.repeatMonths);
  for (let i = 0; next <= today && i < 600; i++) next = addMonthsToDate(next, d.repeatMonths);
  return next;
}

export type DeadlineState = "overdue" | "due" | "upcoming" | "later";

/** Ampel: überfällig, jetzt dran (im Erinnerungszeitraum), in den nächsten 90 Tagen, später. */
export function deadlineState(d: DeadlineInput, today: string): { state: DeadlineState; actionOn: string; days: number } {
  const actionOn = actionDate(d);
  const days = Math.round((Date.parse(actionOn) - Date.parse(today)) / 86_400_000);
  const state: DeadlineState = days < 0 ? "overdue" : actionOn <= addDays(today, d.remindDays) ? "due" : days <= 90 ? "upcoming" : "later";
  return { state, actionOn, days };
}
