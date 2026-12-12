import { describe, expect, it } from "vitest";
import { easterSunday, holidaysBW, nextWorkingDay, taxDeadlines } from "./index";

describe("Feiertage und Werktage", () => {
  it("berechnet Ostern", () => {
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
    expect(easterSunday(2030)).toBe("2030-04-21");
  });

  it("kennt die Feiertage in Baden-Württemberg", () => {
    const h = holidaysBW(2026);
    expect([...h].sort()).toEqual([
      "2026-01-01", "2026-01-06", "2026-04-03", "2026-04-06", "2026-05-01", "2026-05-14",
      "2026-05-25", "2026-06-04", "2026-10-03", "2026-11-01", "2026-12-25", "2026-12-26",
    ]);
  });

  it("schiebt auf den nächsten Werktag", () => {
    expect(nextWorkingDay("2027-07-31")).toBe("2027-08-02"); // Samstag
    expect(nextWorkingDay("2030-06-10")).toBe("2030-06-11"); // Pfingstmontag
    expect(nextWorkingDay("2026-12-25")).toBe("2026-12-28"); // Weihnachten, Wochenende
    expect(nextWorkingDay("2026-12-07")).toBe("2026-12-07");
  });
});

describe("Steuerkalender", () => {
  it("Kleinunternehmer ohne Vorauszahlungen: nur die Erklärungen", () => {
    const d = taxDeadlines({ from: "2026-12-05", to: "2028-12-31", businessStartedOn: "2026-11-01", taxMode: "kleinunternehmer" });
    expect(d.map((x) => [x.key, x.date])).toEqual([["erklaerungen-2026", "2027-08-02"], ["erklaerungen-2027", "2028-07-31"]]);
    expect(d[0]!.title).toBe("Steuererklärungen 2026 abgeben");
    expect(d[0]!.detail).toContain("nur, wenn das Finanzamt sie anfordert");
  });

  it("keine Fristen vor dem Tätigkeitsbeginn", () => {
    const d = taxDeadlines({ from: "2026-01-01", to: "2026-12-31", businessStartedOn: "2026-11-01", taxMode: "kleinunternehmer", incomeTaxPrepayments: true });
    expect(d.some((x) => x.key === "erklaerungen-2025")).toBe(false);
    // Vorauszahlungen erst ab Tätigkeitsbeginn
    expect(d.filter((x) => x.kind === "prepayment").map((x) => x.date)).toEqual(["2026-12-10"]);
  });

  it("Vorauszahlungen nur, wenn festgesetzt, mit Verschiebung", () => {
    const d = taxDeadlines({ from: "2027-01-01", to: "2027-12-31", taxMode: "regel", incomeTaxPrepayments: true, tradeTaxPrepayments: true });
    expect(d.filter((x) => x.key.startsWith("gewst")).map((x) => x.date)).toEqual(["2027-02-15", "2027-05-18", "2027-08-16", "2027-11-15"]);
    expect(d.filter((x) => x.key.startsWith("est")).map((x) => x.date)).toEqual(["2027-03-10", "2027-06-10", "2027-09-10", "2027-12-10"]);
    expect(d.find((x) => x.kind === "return")!.detail).toContain("Umsatzsteuererklärung 2026.");
  });
});
