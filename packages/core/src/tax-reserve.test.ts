import { describe, expect, it } from "vitest";
import { estimateTaxReserve, incomeTax, solidarityTax } from "./index";

describe("Einkommensteuer 2026", () => {
  it("rechnet die Tarifzonen nach § 32a EStG", () => {
    expect(incomeTax(12_348, 2026)).toBe(0);
    expect(incomeTax(12_349, 2026)).toBe(0);
    expect(incomeTax(17_799, 2026)).toBe(1_034);
    expect(incomeTax(20_000, 2026)).toBe(1_570);
    expect(incomeTax(69_878, 2026)).toBe(18_213);
    expect(incomeTax(100_000, 2026)).toBe(30_864);
    expect(incomeTax(300_000, 2026)).toBe(115_529);
  });

  it("rundet das Einkommen auf volle Euro ab", () => {
    expect(incomeTax(20_000.99, 2026)).toBe(incomeTax(20_000, 2026));
  });

  it("Soli erst über der Freigrenze, dann gemildert", () => {
    expect(solidarityTax(20_350, 2026)).toBe(0);
    expect(solidarityTax(25_000, 2026)).toBe(553.35);
    expect(solidarityTax(100_000, 2026)).toBe(5_500);
  });
});

describe("Steuer-Rücklage", () => {
  const base = { otherIncomeCents: 0, year: 2026, churchRate: 0, tradeTaxRate: 400 };

  it("nichts zurücklegen unter dem Grundfreibetrag", () => {
    const r = estimateTaxReserve({ ...base, profitCents: 2_000_00 });
    expect(r.totalCents).toBe(0);
    expect(r.belowBasicAllowance).toBe(true);
    expect(r.exactTariff).toBe(true);
  });

  it("Einkommensteuer auf den Gewinn", () => {
    const r = estimateTaxReserve({ ...base, profitCents: 20_000_00 });
    expect(r.incomeTaxCents).toBe(1_570_00);
    expect(r.totalCents).toBe(1_570_00);
    expect(r.share).toBeCloseTo(0.0785, 4);
  });

  it("rechnet nur den Teil, der durch den Gewinn dazukommt", () => {
    // Lohn verbraucht den Grundfreibetrag schon
    const r = estimateTaxReserve({ ...base, profitCents: 10_000_00, otherIncomeCents: 12_348_00 });
    expect(r.incomeTaxCents).toBe(2_161_00);
    expect(r.belowBasicAllowance).toBe(false);
  });

  it("Kirchensteuer 8 % auf den Anteil", () => {
    const r = estimateTaxReserve({ ...base, profitCents: 20_000_00, churchRate: 8 });
    expect(r.churchCents).toBe(125_60);
    expect(r.totalCents).toBe(1_695_60);
  });

  it("Gewerbesteuer über 24.500 € wird bei Hebesatz 400 % voll angerechnet", () => {
    const r = estimateTaxReserve({ ...base, profitCents: 34_500_00 });
    expect(r.tradeTaxCents).toBe(1_400_00);
    expect(r.incomeTaxCents).toBe(4_120_00);
    expect(r.totalCents).toBe(incomeTax(34_500, 2026) * 100);
  });

  it("höherer Hebesatz kostet mehr", () => {
    const r = estimateTaxReserve({ ...base, profitCents: 34_500_00, tradeTaxRate: 420 });
    expect(r.tradeTaxCents).toBe(1_470_00);
    expect(r.totalCents).toBe(incomeTax(34_500, 2026) * 100 + 70_00);
  });

  it("Verlust: nichts zurücklegen", () => {
    expect(estimateTaxReserve({ ...base, profitCents: -500_00 }).totalCents).toBe(0);
  });

  it("späteres Jahr ohne beschlossenen Tarif rechnet mit 2026", () => {
    const r = estimateTaxReserve({ ...base, profitCents: 20_000_00, year: 2027 });
    expect(r.exactTariff).toBe(false);
    expect(r.tariffYear).toBe(2026);
    expect(r.incomeTaxCents).toBe(1_570_00);
  });
});
