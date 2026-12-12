import { describe, expect, it } from "vitest";
import { addMonths, isMonth, monthBounds, monthOf, monthsToClose, monthTitle } from "./month-close";

describe("Monatsabschluss", () => {
  it("rechnet mit Monaten über Jahresgrenzen", () => {
    expect(addMonths("2026-11", 1)).toBe("2026-12");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2026-03", -15)).toBe("2024-12");
    expect(monthOf("2026-11-30")).toBe("2026-11");
  });

  it("kennt den letzten Tag, auch im Schaltjahr", () => {
    expect(monthBounds("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthBounds("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(monthBounds("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthBounds("2026-12").to).toBe("2026-12-31");
  });

  it("prüft und benennt Monate", () => {
    expect(isMonth("2026-11")).toBe(true);
    expect(isMonth("2026-13")).toBe(false);
    expect(isMonth("2026-1")).toBe(false);
    expect(isMonth(undefined)).toBe(false);
    expect(monthTitle("2026-03")).toBe("März 2026");
  });

  it("listet offene Monate ab Tätigkeitsbeginn bis Vormonat", () => {
    expect(monthsToClose({ today: "2026-12-05", startedOn: "2026-11-01", fallbackStart: "2026-12-01", closed: [] })).toEqual(["2026-11"]);
    expect(monthsToClose({ today: "2027-02-01", startedOn: "2026-11-01", fallbackStart: "2026-12-01", closed: ["2026-12"] })).toEqual(["2026-11", "2027-01"]);
    // Im ersten Monat gibt es noch nichts abzuschließen
    expect(monthsToClose({ today: "2026-11-20", startedOn: "2026-11-01", fallbackStart: "2026-11-01", closed: [] })).toEqual([]);
    // Ohne Tätigkeitsbeginn zählt der Ersatzstart (z. B. Anlage des Kontos)
    expect(monthsToClose({ today: "2027-01-10", startedOn: null, fallbackStart: "2026-12-03", closed: [] })).toEqual(["2026-12"]);
    // Höchstens die letzten 12 Monate
    expect(monthsToClose({ today: "2029-01-15", startedOn: "2026-11-01", fallbackStart: "2026-11-01", closed: [] })).toHaveLength(12);
  });
});
