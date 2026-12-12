import { addDays, TIME_ZONE } from "@kos/core";

/** "1 Rechnung", "3 Rechnungen" */
export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("de-DE")} ${n === 1 ? one : many}`;
}

const longFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const shortFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });

/** "2026-12-04" → "Freitag, 4. Dezember 2026" */
export const longDate = (date: string) => longFmt.format(new Date(date));

/** "Heute", "Morgen", "Gestern" oder "Mo., 07.12." */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Heute";
  if (date === addDays(today, 1)) return "Morgen";
  if (date === addDays(today, -1)) return "Gestern";
  return shortFmt.format(new Date(date));
}

const dateTimeFmt = new Intl.DateTimeFormat("de-DE", {
  weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE,
});

/** Zeitpunkt in deutscher Ortszeit: "Fr., 04.12.2026, 08:12" */
export const dateTime = (d: Date) => dateTimeFmt.format(d);

/** "gerade eben", "vor 5 Minuten", "vor 3 Stunden", "vor 2 Tagen" */
export function ago(d: Date, now = new Date()): string {
  const min = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000));
  if (min < 2) return "gerade eben";
  if (min < 60) return `vor ${min} Minuten`;
  const hours = Math.floor(min / 60);
  if (hours < 48) return hours === 1 ? "vor 1 Stunde" : `vor ${hours} Stunden`;
  return `vor ${Math.floor(hours / 24)} Tagen`;
}

/** "980 Byte", "512 KB", "3,4 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Byte`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024).toLocaleString("de-DE")} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
}

/** Strecke einer Überführung: "Ludwigsburg → Berlin", nur Ziel: "nach Berlin", sonst der Ort. */
export function route(from?: string | null, to?: string | null): string {
  if (from && to) return `${from} → ${to}`;
  if (to) return `nach ${to}`;
  return from ?? "";
}
