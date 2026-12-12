import { describe, expect, it } from "vitest";
import { categoryLabel } from "./euer";
import { buildEuerForm, elsterAmount, euerFormYear, type EuerFormRow } from "./euer-form";

const inc = (cat: string, net: number, vat = 0): EuerFormRow => ({ direction: "income", euerCategory: cat, netCents: net, vatCents: vat });
const exp = (cat: string, net: number, vat = 0, text?: string): EuerFormRow => ({ direction: "expense", euerCategory: cat, netCents: net, vatCents: vat, text });

describe("buildEuerForm", () => {
  it("Kleinunternehmer: alle Einnahmen in Zeile 12, Schadensersatz zusätzlich als davon", () => {
    const f = buildEuerForm([inc("betriebseinnahmen", 150000), inc("betriebseinnahmen", 30000), inc("sonstige_einnahmen", 20000)], "kleinunternehmer", 2026, categoryLabel);
    expect(f.income.map((e) => [e.line, e.kz, e.cents])).toEqual([[12, "111", 200000], [13, "119", 20000]]);
    expect(f.income[0]!.parts).toEqual([
      { label: "Betriebseinnahmen", cents: 180000, count: 2 },
      { label: "Sonstige Betriebseinnahmen (kein Umsatz)", cents: 20000, count: 1 },
    ]);
    expect(f.sumIncome).toMatchObject({ line: 23, kz: "159", cents: 200000 });
  });

  it("Kleinunternehmer ohne Einnahmen: Zeile 12 steht trotzdem da", () => {
    const f = buildEuerForm([exp("bank", 500)], "kleinunternehmer", 2026, categoryLabel);
    expect(f.income).toEqual([expect.objectContaining({ line: 12, cents: 0 })]);
    expect(f.profit).toBe(-500);
  });

  it("ordnet Ausgaben den Zeilen 2026 zu und fasst gleiche Zeilen zusammen", () => {
    const f = buildEuerForm([
      exp("reisekosten", 4990, 0, "Deutsche Bahn"),
      exp("reisekosten", 8900, 0, "Hotel Krone Ulm"),
      exp("kfz", 6000, 0, "Aral"),
      exp("software", 2000),
      exp("bank", 600),
      exp("sonstige", 1000),
      exp("unbekannt", 100),
      exp("telekommunikation", 1999),
    ], "kleinunternehmer", 2026, categoryLabel);
    expect(f.expenses.map((e) => [e.line, e.kz, e.cents])).toEqual([
      [44, "280", 1999],
      [45, "221", 8900],
      [51, "228", 2000],
      [61, "183", 1700],
      [71, "146", 10990],
    ]);
    expect(f.expenses.find((e) => e.kz === "221")!.parts[0]!.label).toBe("Reisekosten (Bahn, Bus, Taxi, Übernachtung): Übernachtungen");
    expect(f.sumExpenses).toMatchObject({ line: 76, kz: "199", cents: 1999 + 8900 + 2000 + 1700 + 10990 });
    expect(f.profit).toBe(-f.sumExpenses.cents);
  });

  it("Kleinunternehmer: Ausgaben brutto, keine Vorsteuer-Zeile", () => {
    const f = buildEuerForm([exp("buero", 1000, 190)], "kleinunternehmer", 2026, categoryLabel);
    expect(f.expenses.map((e) => [e.kz, e.cents])).toEqual([["229", 1190]]);
  });

  it("Regelbesteuerung: netto, Umsatzsteuer und Vorsteuer getrennt, Stornos mindern", () => {
    const f = buildEuerForm([
      inc("betriebseinnahmen", 100000, 19000),
      inc("betriebseinnahmen", -10000, -1900),
      inc("sonstige_einnahmen", 5000),
      exp("software", 1000, 190),
    ], "regel", 2026, categoryLabel);
    expect(f.income.map((e) => [e.line, e.kz, e.cents])).toEqual([[15, "112", 90000], [16, "103", 5000], [17, "140", 17100]]);
    expect(f.expenses.map((e) => [e.line, e.kz, e.cents])).toEqual([[51, "228", 1000], [58, "185", 190]]);
    expect(f.sumIncome.cents).toBe(112100);
    expect(f.sumExpenses.cents).toBe(1190);
    expect(f.profit).toBe(110910);
  });

  it("andere Jahre: Zeilen des nächstliegenden gepflegten Vordrucks, nicht exakt", () => {
    expect(euerFormYear(2026)).toEqual({ formYear: 2026, exact: true });
    expect(euerFormYear(2027)).toEqual({ formYear: 2026, exact: false });
    expect(euerFormYear(2025)).toEqual({ formYear: 2026, exact: false });
  });
});

describe("elsterAmount", () => {
  it("ohne Tausenderpunkt, mit Komma", () => {
    expect(elsterAmount(123456)).toBe("1234,56");
    expect(elsterAmount(5)).toBe("0,05");
    expect(elsterAmount(-1050)).toBe("-10,50");
  });
});
