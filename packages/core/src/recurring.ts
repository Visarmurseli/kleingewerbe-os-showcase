import { addMonthsToDate } from "./deadlines";
import { addDays } from "./time";

/** Wie oft eine wiederkehrende Rechnung entsteht, in Monaten */
export const RECURRING_INTERVALS = { 1: "monatlich", 3: "vierteljährlich", 6: "halbjährlich", 12: "jährlich" } as const;
export type RecurringInterval = keyof typeof RECURRING_INTERVALS;
export const isRecurringInterval = (n: number): n is RecurringInterval => n in RECURRING_INTERVALS;

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

/**
 * Nächster Stichtag nach `current`. Gerechnet wird immer vom ersten Stichtag aus, damit der 31. nach einem kurzen
 * Monat wieder der 31. wird (31.01. → 28.02. → 31.03.).
 */
export function nextRunAfter(start: string, months: number, current: string): string {
  const k = Math.round((monthIndex(current) - monthIndex(start)) / months) + 1;
  let next = addMonthsToDate(start, Math.max(1, k) * months);
  while (next <= current) next = addMonthsToDate(start, (Math.round((monthIndex(next) - monthIndex(start)) / months) + 1) * months);
  return next;
}

/**
 * Leistungszeitraum einer Rechnung zum Stichtag: im Voraus der Zeitraum ab dem Stichtag,
 * im Nachhinein der Zeitraum bis zum Tag davor.
 */
export function recurringPeriod(start: string, months: number, runDate: string, inAdvance: boolean): { from: string; to: string } {
  if (inAdvance) return { from: runDate, to: addDays(nextRunAfter(start, months, runDate), -1) };
  const k = Math.round((monthIndex(runDate) - monthIndex(start)) / months);
  const prev = addMonthsToDate(start, (k - 1) * months);
  return { from: prev, to: addDays(runDate, -1) };
}

/**
 * Alle Stichtage von `next` bis heute (höchstens bis zum Enddatum), z. B. wenn der PC ein paar Monate aus war.
 * Höchstens `max` auf einmal, damit ein falsch eingetragenes Datum nicht hunderte Entwürfe erzeugt.
 */
export function dueRuns(start: string, months: number, next: string, today: string, endDate: string | null, max = 12): string[] {
  const out: string[] = [];
  let d = next;
  while (d <= today && (!endDate || d <= endDate) && out.length < max) {
    out.push(d);
    d = nextRunAfter(start, months, d);
  }
  return out;
}
