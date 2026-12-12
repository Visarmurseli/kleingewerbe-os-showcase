import { describe, expect, it } from "vitest";
import { addDays, formatDuration, jobQuantity, jobValue, localToUtc, minutesBetween, mondayOf, utcToLocal } from "./index";

describe("Zeitzonen", () => {
  it("rechnet Winter- und Sommerzeit richtig", () => {
    expect(localToUtc("2026-12-05", "09:30").toISOString()).toBe("2026-12-05T08:30:00.000Z");
    expect(localToUtc("2026-07-01", "09:30").toISOString()).toBe("2026-07-01T07:30:00.000Z");
    // Tag der Umstellung auf Sommerzeit
    expect(localToUtc("2026-03-29", "12:00").toISOString()).toBe("2026-03-29T10:00:00.000Z");
  });
  it("wandelt zurück in Ortszeit", () => {
    expect(utcToLocal(new Date("2026-12-05T23:30:00Z"))).toEqual({ date: "2026-12-06", time: "00:30" });
  });
  it("findet den Montag und zählt Tage", () => {
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
  });
  it("misst Dauer", () => {
    expect(minutesBetween("08:15", "12:45")).toBe(270);
    expect(minutesBetween("22:00", "01:30")).toBe(210);
    expect(formatDuration(95)).toBe("1:35 h");
  });
});

describe("Einsätze", () => {
  it("rundet Stunden auf Viertelstunden und zieht Pausen ab", () => {
    expect(jobQuantity({ unit: "Std", minutes: 100, breakMinutes: 0 })).toBe(1.75);
    expect(jobQuantity({ unit: "Std", minutes: 270, breakMinutes: 30 })).toBe(4);
    expect(jobQuantity({ unit: "Std", minutes: 61 }, 0)).toBe(1.017);
  });
  it("nimmt Kilometer oder Menge", () => {
    expect(jobQuantity({ unit: "km", kilometers: 312.5 })).toBe(312.5);
    expect(jobQuantity({ unit: "Pauschale" })).toBe(1);
    expect(jobValue(1.75, 6550)).toBe(11463);
  });
});
