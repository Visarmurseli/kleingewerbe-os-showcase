import { describe, expect, it } from "vitest";
import { buildICalendar, foldLine } from "./index";

const now = new Date("2026-12-05T10:00:00Z");

describe("iCalendar", () => {
  it("baut Termine mit Uhrzeit in UTC und ganztägige Fristen", () => {
    const ics = buildICalendar({
      name: "Vismuv",
      refreshMinutes: 60,
      events: [
        { uid: "a1@kos", summary: "Überführung Golf, Autohaus Süd", start: new Date("2026-12-07T07:30:00Z"), end: new Date("2026-12-07T11:00:00Z"), location: "Ludwigsburg; Hof 2", description: "Ziel: München\nSchlüssel beim Pförtner", url: "http://100.1.2.3:3000/termine/a1", updatedAt: new Date("2026-12-04T20:00:00Z") },
        { uid: "frist-euer-2026@kos", summary: "EÜR 2026 abgeben", date: "2027-07-31" },
      ],
    }, now);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(ics).toContain("X-WR-CALNAME:Vismuv");
    expect(ics).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT60M");
    expect(ics).toContain("DTSTART:20261207T073000Z\r\nDTEND:20261207T110000Z");
    expect(ics).toContain("SUMMARY:Überführung Golf\\, Autohaus Süd");
    expect(ics).toContain("LOCATION:Ludwigsburg\\; Hof 2");
    expect(ics).toContain("DESCRIPTION:Ziel: München\\nSchlüssel beim Pförtner");
    expect(ics).toContain("DTSTAMP:20261204T200000Z");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270731\r\nDTEND;VALUE=DATE:20270801");
    expect(ics).toContain("DTSTAMP:20261205T100000Z");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it("setzt das Ende nie vor den Anfang", () => {
    const ics = buildICalendar({ name: "x", events: [{ uid: "u", summary: "s", start: new Date("2026-12-07T10:00:00Z"), end: new Date("2026-12-07T09:00:00Z") }] }, now);
    expect(ics).toContain("DTEND:20261207T100000Z");
  });

  it("bricht lange Zeilen nach 75 Bytes um, ohne Umlaute zu zerteilen", () => {
    const line = `DESCRIPTION:${"Überführung ".repeat(20)}`;
    const folded = foldLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join("")).toBe(line);
    expect(foldLine("SUMMARY:kurz")).toBe("SUMMARY:kurz");
  });
});
