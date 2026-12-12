import { describe, expect, it } from "vitest";
import { dueRuns, nextRunAfter, recurringPeriod } from "./index";

describe("Wiederkehrende Rechnungen", () => {
  it("nächster Stichtag bleibt am Monatsende", () => {
    expect(nextRunAfter("2027-01-31", 1, "2027-01-31")).toBe("2027-02-28");
    expect(nextRunAfter("2027-01-31", 1, "2027-02-28")).toBe("2027-03-31");
    expect(nextRunAfter("2027-01-15", 3, "2027-01-15")).toBe("2027-04-15");
    expect(nextRunAfter("2026-12-01", 12, "2026-12-01")).toBe("2027-12-01");
  });

  it("Leistungszeitraum im Voraus und im Nachhinein", () => {
    expect(recurringPeriod("2027-01-01", 1, "2027-02-01", true)).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(recurringPeriod("2027-01-01", 1, "2027-02-01", false)).toEqual({ from: "2027-01-01", to: "2027-01-31" });
    expect(recurringPeriod("2027-01-01", 3, "2027-04-01", false)).toEqual({ from: "2027-01-01", to: "2027-03-31" });
    expect(recurringPeriod("2027-01-31", 1, "2027-02-28", true)).toEqual({ from: "2027-02-28", to: "2027-03-30" });
  });

  it("holt verpasste Stichtage nach, bis heute und bis zum Ende", () => {
    expect(dueRuns("2027-01-01", 1, "2027-01-01", "2027-03-15", null)).toEqual(["2027-01-01", "2027-02-01", "2027-03-01"]);
    expect(dueRuns("2027-01-01", 1, "2027-01-01", "2027-03-15", "2027-02-10")).toEqual(["2027-01-01", "2027-02-01"]);
    expect(dueRuns("2027-01-01", 1, "2027-04-01", "2027-03-15", null)).toEqual([]);
    expect(dueRuns("2020-01-01", 1, "2020-01-01", "2027-03-15", null)).toHaveLength(12);
  });
});
