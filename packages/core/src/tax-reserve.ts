import type { Cents } from "./money";

/**
 * Einkommensteuertarif nach § 32a Abs. 1 EStG. Für spätere Jahre gilt der letzte bekannte Tarif, bis ein neuer
 * beschlossen ist (Stand Dezember 2026: der Tarif 2027 ist nur ein Entwurf).
 */
type Tariff = { year: number; basic: number; zone2End: number; zone3End: number; zone4End: number; a2: number; b2: number; a3: number; b3: number; c3: number; c4: number; c5: number; soliFree: number };

const TARIFFS: Tariff[] = [
  // § 32a EStG ab VZ 2026; Soli-Freigrenze 20.350 € Einkommensteuer (Einzelveranlagung)
  { year: 2026, basic: 12_348, zone2End: 17_799, zone3End: 69_878, zone4End: 277_825, a2: 914.51, b2: 1_400, a3: 173.10, b3: 2_397, c3: 1_034.87, c4: 11_135.63, c5: 19_470.38, soliFree: 20_350 },
];

function tariffFor(year: number): { t: Tariff; exact: boolean } {
  const exact = TARIFFS.find((t) => t.year === year);
  if (exact) return { t: exact, exact: true };
  const older = TARIFFS.filter((t) => t.year < year).sort((a, b) => b.year - a.year)[0];
  return { t: older ?? TARIFFS[0]!, exact: false };
}

/** Tarifliche Einkommensteuer in vollen Euro für ein zu versteuerndes Einkommen in Euro (Einzelveranlagung). */
export function incomeTax(income: number, year: number): number {
  const { t } = tariffFor(year);
  const x = Math.floor(Math.max(0, income));
  let tax: number;
  if (x <= t.basic) tax = 0;
  else if (x <= t.zone2End) {
    const y = (x - t.basic) / 10_000;
    tax = (t.a2 * y + t.b2) * y;
  } else if (x <= t.zone3End) {
    const z = (x - t.zone2End) / 10_000;
    tax = (t.a3 * z + t.b3) * z + t.c3;
  } else if (x <= t.zone4End) tax = 0.42 * x - t.c4;
  else tax = 0.45 * x - t.c5;
  return Math.floor(tax + 1e-9);
}

/** Solidaritätszuschlag in Euro auf eine Einkommensteuer in Euro: Freigrenze, danach Milderungszone (11,9 %). */
export function solidarityTax(tax: number, year: number): number {
  const { t } = tariffFor(year);
  if (tax <= t.soliFree) return 0;
  return Math.floor(Math.min(tax * 0.055, (tax - t.soliFree) * 0.119) * 100) / 100;
}

/** Freibetrag für Einzelunternehmen bei der Gewerbesteuer (§ 11 GewStG) */
export const TRADE_TAX_ALLOWANCE = 24_500;

export type TaxReserveInput = {
  /** Gewinn aus dem Gewerbe (EÜR) in Cent */
  profitCents: Cents;
  /** Übriges zu versteuerndes Einkommen im selben Jahr in Cent (z. B. Lohn nach Abzügen), 0 wenn keins */
  otherIncomeCents: Cents;
  year: number;
  /** Kirchensteuersatz in Prozent: 0, 8 (Baden-Württemberg, Bayern) oder 9 */
  churchRate: number;
  /** Hebesatz der Gemeinde in Prozent, z. B. 400 */
  tradeTaxRate: number;
};

export type TaxReserve = {
  /** Summe, die zurückgelegt werden sollte, in Cent */
  totalCents: Cents;
  incomeTaxCents: Cents;
  solidarityCents: Cents;
  churchCents: Cents;
  tradeTaxCents: Cents;
  /** Anteil am Gewinn (0..1) */
  share: number;
  /** Gewinn liegt mit dem übrigen Einkommen unter dem Grundfreibetrag */
  belowBasicAllowance: boolean;
  basicAllowanceCents: Cents;
  /** Tarif des Jahres ist beschlossen; sonst wurde mit dem letzten bekannten gerechnet */
  exactTariff: boolean;
  tariffYear: number;
};

/**
 * Was vom Gewinn ungefähr ans Finanzamt geht: der Teil der Einkommensteuer (mit Soli und Kirchensteuer), der durch den
 * Gewinn dazukommt, plus Gewerbesteuer über dem Freibetrag. Die Gewerbesteuer wird nach § 35 EStG bis zum 4-fachen
 * Messbetrag auf die Einkommensteuer angerechnet. Eine Schätzung ohne Sonderausgaben, Freibeträge und Zusammenveranlagung.
 */
export function estimateTaxReserve(i: TaxReserveInput): TaxReserve {
  const { t, exact } = tariffFor(i.year);
  const profit = Math.max(0, i.profitCents) / 100;
  const other = Math.max(0, i.otherIncomeCents) / 100;
  const without = incomeTax(other, i.year);
  const withProfit = incomeTax(other + profit, i.year);

  // Gewerbesteuer: Gewinn minus Freibetrag, auf volle 100 € abgerundet, Messzahl 3,5 %
  const base = Math.floor(Math.max(0, profit - TRADE_TAX_ALLOWANCE) / 100) * 100;
  const measure = base * 0.035;
  const tradeTax = Math.round(measure * (i.tradeTaxRate / 100) * 100) / 100;
  // Anrechnung auf die Einkommensteuer: höchstens 4-facher Messbetrag, die tatsächliche Gewerbesteuer und die Steuer auf den Gewinn
  const credit = Math.min(measure * 4, tradeTax, withProfit - without);
  const incomeTaxTotal = Math.max(0, withProfit - credit);
  const incomeTaxShare = Math.max(0, incomeTaxTotal - without);
  const soli = Math.max(0, solidarityTax(incomeTaxTotal, i.year) - solidarityTax(without, i.year));
  const church = (incomeTaxShare * i.churchRate) / 100;

  const cents = (euro: number) => Math.round(euro * 100);
  const total = cents(incomeTaxShare) + cents(soli) + cents(church) + cents(tradeTax);
  return {
    totalCents: total,
    incomeTaxCents: cents(incomeTaxShare),
    solidarityCents: cents(soli),
    churchCents: cents(church),
    tradeTaxCents: cents(tradeTax),
    share: profit > 0 ? total / i.profitCents : 0,
    belowBasicAllowance: other + profit <= t.basic,
    basicAllowanceCents: t.basic * 100,
    exactTariff: exact,
    tariffYear: t.year,
  };
}
