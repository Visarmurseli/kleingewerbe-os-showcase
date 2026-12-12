import { describe, expect, it } from "vitest";
import { guessExpenseCategory, splitGross, summarizeEuer } from "./index";

describe("splitGross", () => {
  it("Kleinunternehmer: voller Betrag ist Ausgabe", () => {
    expect(splitGross(119_00, 19, "kleinunternehmer")).toEqual({ net: 119_00, vat: 0 });
  });
  it("Regelbesteuerung: Vorsteuer herausrechnen", () => {
    expect(splitGross(119_00, 19, "regel")).toEqual({ net: 100_00, vat: 19_00 });
    expect(splitGross(10_00, 7, "regel")).toEqual({ net: 9_35, vat: 65 });
    expect(splitGross(50_00, 0, "regel")).toEqual({ net: 50_00, vat: 0 });
  });
});

describe("summarizeEuer", () => {
  it("summiert Einnahmen, Ausgaben, Gegenbuchungen und Monate", () => {
    const s = summarizeEuer([
      { date: "2026-11-10", direction: "income", netCents: 350_50, vatCents: 0, euerCategory: "betriebseinnahmen" },
      { date: "2026-11-12", direction: "expense", netCents: 29_90, vatCents: 0, euerCategory: "reisekosten" },
      { date: "2026-12-01", direction: "expense", netCents: 12_00, vatCents: 0, euerCategory: "buero" },
      { date: "2026-12-02", direction: "expense", netCents: -12_00, vatCents: 0, euerCategory: "buero" },
    ]);
    expect(s.income).toBe(350_50);
    expect(s.expenses).toBe(29_90);
    expect(s.profit).toBe(320_60);
    expect(s.byCategory.map((c) => c.category)).toEqual(["betriebseinnahmen", "reisekosten"]);
    expect(s.byMonth[10]).toEqual({ month: 11, income: 350_50, expenses: 29_90 });
    expect(s.byMonth[11]!.expenses).toBe(0);
  });

  it("zählt sonstige Einnahmen in der EÜR, aber nicht zum Umsatz für die Kleinunternehmergrenze", () => {
    const s = summarizeEuer([
      { date: "2026-11-10", direction: "income", netCents: 450_00, vatCents: 0, euerCategory: "betriebseinnahmen" },
      { date: "2026-11-20", direction: "income", netCents: 120_00, vatCents: 0, euerCategory: "sonstige_einnahmen" },
      { date: "2026-11-21", direction: "income", netCents: -50_00, vatCents: 0, euerCategory: "betriebseinnahmen" },
    ]);
    expect(s.income).toBe(520_00);
    expect(s.revenue).toBe(400_00);
    expect(s.byCategory.map((c) => c.label)).toEqual(["Betriebseinnahmen", "Sonstige Betriebseinnahmen (kein Umsatz)"]);
  });
});

describe("guessExpenseCategory", () => {
  it("erkennt typische Händler", () => {
    expect(guessExpenseCategory("Deutsche Bahn")).toBe("reisekosten");
    expect(guessExpenseCategory("DB Fernverkehr AG")).toBe("reisekosten");
    expect(guessExpenseCategory("FlixBus")).toBe("reisekosten");
    expect(guessExpenseCategory("ARAL Tankstelle Ludwigsburg")).toBe("kfz");
    expect(guessExpenseCategory("Shell")).toBe("kfz");
    expect(guessExpenseCategory("Telekom Deutschland GmbH")).toBe("telekommunikation");
    expect(guessExpenseCategory("BG Verkehr")).toBe("versicherungen");
    expect(guessExpenseCategory("Steuerberater Müller")).toBe("rechtsberatung");
  });

  it("rät nicht bei unklaren Händlern", () => {
    expect(guessExpenseCategory("Amazon")).toBeNull();
    expect(guessExpenseCategory("Starbucks")).toBeNull();
    expect(guessExpenseCategory("Jetzt Bäckerei")).toBeNull();
    expect(guessExpenseCategory("")).toBeNull();
  });
});
