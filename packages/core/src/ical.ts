/**
 * iCalendar (RFC 5545) für Kalender-Abos: Handy- und PC-Kalender holen darüber Termine und Fristen ab.
 * Zeiten mit Uhrzeit gehen in UTC raus, ganztägige Einträge als Datum. So braucht es keine Zeitzonen-Definition.
 */

export type CalendarEvent = {
  /** Dauerhaft gleiche, weltweit eindeutige Kennung, z. B. "<id>@kleingewerbe-os". */
  uid: string;
  summary: string;
  description?: string | null;
  location?: string | null;
  url?: string | null;
  /** Letzte Änderung; Kalender erkennen daran, dass sich etwas geändert hat. */
  updatedAt?: Date;
  status?: "CONFIRMED" | "TENTATIVE" | "CANCELLED";
} & (
  | { start: Date; end: Date }
  /** Ganztägig, Datum als YYYY-MM-DD; endDate ist der letzte Tag (einschließlich), Standard: gleicher Tag. */
  | { date: string; endDate?: string }
);

export type Calendar = {
  name: string;
  description?: string;
  /** Wie oft der Kalender nachsehen soll, in Minuten (Hinweis, die Apps entscheiden selbst). */
  refreshMinutes?: number;
  events: CalendarEvent[];
};

const escapeText = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");

const pad = (n: number) => String(n).padStart(2, "0");
const utcStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const dateValue = (iso: string) => iso.replace(/-/g, "");

function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Bricht Zeilen nach 75 Bytes um (RFC 5545, 3.1), ohne UTF-8-Zeichen zu zerteilen. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const len = enc.encode(ch).length;
    // Folgezeilen beginnen mit einem Leerzeichen, das mitzählt.
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + len > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += len;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

export function buildICalendar(cal: Calendar, now = new Date()): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kleingewerbe OS//Kalender//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(cal.name)}`,
    ...(cal.description ? [`X-WR-CALDESC:${escapeText(cal.description)}`] : []),
  ];
  if (cal.refreshMinutes) {
    lines.push(`REFRESH-INTERVAL;VALUE=DURATION:PT${cal.refreshMinutes}M`, `X-PUBLISHED-TTL:PT${cal.refreshMinutes}M`);
  }
  for (const e of cal.events) {
    lines.push("BEGIN:VEVENT", `UID:${escapeText(e.uid)}`, `DTSTAMP:${utcStamp(e.updatedAt ?? now)}`);
    if ("date" in e) {
      lines.push(`DTSTART;VALUE=DATE:${dateValue(e.date)}`, `DTEND;VALUE=DATE:${dateValue(nextDay(e.endDate ?? e.date))}`, "TRANSP:TRANSPARENT");
    } else {
      const end = e.end > e.start ? e.end : e.start;
      lines.push(`DTSTART:${utcStamp(e.start)}`, `DTEND:${utcStamp(end)}`);
    }
    lines.push(`SUMMARY:${escapeText(e.summary)}`);
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    if (e.updatedAt) lines.push(`LAST-MODIFIED:${utcStamp(e.updatedAt)}`);
    if (e.status) lines.push(`STATUS:${e.status}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
