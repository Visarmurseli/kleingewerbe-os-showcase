import { describe, expect, it } from "vitest";
import {
  calculateInvoice,
  eurosToCents,
  isFoundingYear,
  KLEINUNTERNEHMER_HINWEIS,
  kleinunternehmerStatus,
  parseDecimal,
  roundCents,
  takeNextNumber,
} from "./index";

describe("money", () => {
  it("rundet kaufmännisch", () => {
    expect(eurosToCents(1.005)).toBe(101);
    expect(roundCents(-2.5)).toBe(-3);
  });

  it("liest Zahlen mit Komma oder Punkt", () => {
    expect(parseDecimal("29,90")).toBe(29.9);
    expect(parseDecimal("29.90")).toBe(29.9); // englische Handytastatur: nicht 2.990
    expect(parseDecimal("1.5")).toBe(1.5);
    expect(parseDecimal("0,75")).toBe(0.75);
    expect(parseDecimal(",5")).toBe(0.5);
    expect(parseDecimal("1.234,56")).toBe(1234.56);
    expect(parseDecimal("1,234.56")).toBe(1234.56);
    expect(parseDecimal("1.234")).toBe(1234); // deutscher Tausenderpunkt
    expect(parseDecimal("1.234.567")).toBe(1234567);
    expect(parseDecimal(" 12,50 € ")).toBe(12.5);
    expect(parseDecimal("1 234,50")).toBe(1234.5);
    expect(parseDecimal("-3,20")).toBe(-3.2);
    expect(parseDecimal("89")).toBe(89);
  });

  it("lehnt Unsinn ab", () => {
    for (const bad of ["", " ", "abc", "1,2,3", "1.23.4", "12a", "--1", "1.234,5.6", "€"]) expect(parseDecimal(bad)).toBeNull();
  });
});

describe("calculateInvoice", () => {
  const lines = [
    { description: "Support", quantity: 1.5, unit: "Std", unitPriceNet: 8500, vatRate: 19 as const },
    { description: "Überführung", quantity: 1, unit: "Pauschale", unitPriceNet: 24900, vatRate: 19 as const },
    { description: "Fachbuch", quantity: 1, unit: "Stk", unitPriceNet: 2999, vatRate: 7 as const },
  ];

  it("berechnet USt je Steuersatz bei Regelbesteuerung", () => {
    const t = calculateInvoice(lines, "regel");
    expect(t.net).toBe(12750 + 24900 + 2999);
    expect(t.breakdown).toEqual([
      { rate: 19, net: 37650, vat: 7154 },
      { rate: 7, net: 2999, vat: 210 },
    ]);
    expect(t.gross).toBe(t.net + 7154 + 210);
    expect(t.notes).toEqual([]);
  });

  it("weist als Kleinunternehmer keine USt aus und setzt den Hinweis", () => {
    const t = calculateInvoice(lines, "kleinunternehmer");
    expect(t.vat).toBe(0);
    expect(t.gross).toBe(t.net);
    expect(t.notes).toContain(KLEINUNTERNEHMER_HINWEIS);
  });
});

describe("kleinunternehmerStatus", () => {
  it("warnt ab 80 % der Grenze", () => {
    expect(kleinunternehmerStatus(20_000_00, 50_000_00).level).toBe("ok");
    expect(kleinunternehmerStatus(20_000_00, 85_000_00).level).toBe("warn");
    expect(kleinunternehmerStatus(20_000_00, 100_000_01).level).toBe("exceeded");
    expect(kleinunternehmerStatus(25_000_01, 0).eligible).toBe(false);
  });

  it("nutzt im Gründungsjahr die Grenze von 25.000 €", () => {
    const s = kleinunternehmerStatus(0, 21_000_00, { foundingYear: true });
    expect(s.currentLimit).toBe(25_000_00);
    expect(s.level).toBe("warn");
    expect(s.eligible).toBe(true);
    expect(kleinunternehmerStatus(0, 25_000_01, { foundingYear: true }).level).toBe("exceeded");
    // ohne Gründungsjahr wären 25.000,01 € im laufenden Jahr noch erlaubt, nur nicht im Folgejahr
    const normal = kleinunternehmerStatus(0, 25_000_01);
    expect(normal.eligible).toBe(true);
    expect(normal.nextYearEligible).toBe(false);
  });

  it("erkennt das Gründungsjahr am Tätigkeitsbeginn", () => {
    expect(isFoundingYear("2026-11-01", 2026)).toBe(true);
    expect(isFoundingYear("2026-11-01", 2027)).toBe(false);
    expect(isFoundingYear(null, 2026)).toBe(false);
  });
});

describe("takeNextNumber", () => {
  it("zählt fortlaufend und beginnt im neuen Jahr bei 1", () => {
    const a = takeNextNumber({ prefix: "RE", year: 2026, next: 41 }, 2026);
    expect(a.number).toBe("RE-2026-0041");
    const b = takeNextNumber(a.seq, 2027);
    expect(b.number).toBe("RE-2027-0001");
    expect(b.seq.next).toBe(2);
  });
});
