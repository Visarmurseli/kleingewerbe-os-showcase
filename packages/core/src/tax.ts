/** Steuermodus einer Firma. */
export type TaxMode = "kleinunternehmer" | "regel";

/** Umsatzsteuersätze in Prozent, die in Deutschland üblich sind. */
export type VatRate = 0 | 7 | 19;

/** Pflichthinweis für Rechnungen von Kleinunternehmern (§ 19 UStG). */
export const KLEINUNTERNEHMER_HINWEIS =
  "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.";

/** Grenzen der Kleinunternehmerregelung ab 2025 (Nettoumsatz in Cent). */
export const KLEINUNTERNEHMER_GRENZE_VORJAHR = 25_000_00;
export const KLEINUNTERNEHMER_GRENZE_LAUFEND = 100_000_00;

export type KleinunternehmerStatus = {
  /** Darf im laufenden Jahr (noch) als Kleinunternehmer abrechnen. */
  eligible: boolean;
  /** Grenze, die im laufenden Jahr gilt (Cent): 25.000 € im Gründungsjahr, sonst 100.000 €. */
  currentLimit: number;
  /** Laufendes Jahr ist das Jahr der Gründung. */
  foundingYear: boolean;
  /** Anteil der Grenze des laufenden Jahres (0..1+). */
  shareOfCurrentLimit: number;
  /** Anteil von 25.000 €: Wer darunter bleibt, ist auch im Folgejahr Kleinunternehmer. */
  shareOfNextYearLimit: number;
  /** Bleibt der Umsatz so, gilt die Regelung auch im Folgejahr. */
  nextYearEligible: boolean;
  /** Warnstufe für das Dashboard. */
  level: "ok" | "warn" | "exceeded";
};

/** Liegt der Tätigkeitsbeginn (YYYY-MM-DD) im angegebenen Jahr? */
export function isFoundingYear(businessStartedOn: string | null | undefined, year: number): boolean {
  return Boolean(businessStartedOn && businessStartedOn.slice(0, 4) === String(year));
}

/**
 * Prüft die Kleinunternehmerregelung (§ 19 UStG ab 2025, Gesamtumsatz netto nach Zahlungseingang).
 * Wer die Vorjahresgrenze überschritten hat, ist von Anfang an regelbesteuert.
 * Wer im laufenden Jahr die 100.000 € überschreitet, ist ab diesem Umsatz regelbesteuert.
 * Im Gründungsjahr gilt nach Auffassung der Finanzverwaltung die Grenze von 25.000 € (ohne Hochrechnung).
 */
export function kleinunternehmerStatus(
  revenuePreviousYear: number,
  revenueCurrentYear: number,
  options: { foundingYear?: boolean; warnAt?: number } = {},
): KleinunternehmerStatus {
  const foundingYear = options.foundingYear ?? false;
  const warnAt = options.warnAt ?? 0.8;
  const currentLimit = foundingYear ? KLEINUNTERNEHMER_GRENZE_VORJAHR : KLEINUNTERNEHMER_GRENZE_LAUFEND;
  const share = revenueCurrentYear / currentLimit;
  const eligible =
    (foundingYear || revenuePreviousYear <= KLEINUNTERNEHMER_GRENZE_VORJAHR) && revenueCurrentYear <= currentLimit;
  const level = !eligible ? "exceeded" : share >= warnAt ? "warn" : "ok";
  return {
    eligible,
    currentLimit,
    foundingYear,
    shareOfCurrentLimit: share,
    shareOfNextYearLimit: revenueCurrentYear / KLEINUNTERNEHMER_GRENZE_VORJAHR,
    nextYearEligible: revenueCurrentYear <= KLEINUNTERNEHMER_GRENZE_VORJAHR,
    level,
  };
}
