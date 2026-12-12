/**
 * km-Stand aus dem erkannten Text eines Tachofotos. Auf dem Foto stehen oft mehrere Zahlen (Tageskilometer, Reichweite,
 * Uhrzeit, Temperatur); gesucht ist der Gesamt-km-Stand: eine ganze Zahl, meist die größte, oft mit „km“ dahinter.
 * Mit min/max (km-Stand des anderen Protokolls) fallen unmögliche Werte weg.
 */
export function parseOdometerText(text: string, range: { min?: number | null; max?: number | null } = {}): number | null {
  const candidates: { km: number; unit: boolean }[] = [];
  // Zahlen mit Tausenderpunkt (48.250) oder ohne (48250); Dezimalzahlen (123,4 / 123.4) und Uhrzeiten (12:30) zählen nicht
  const re = /(?<![\d.,:])(\d{1,3}(?:[.\s]\d{3})+|\d{3,7})(?![\d,:]|\.\d(?!\d{2}))(\s*km\b)?/gi;
  for (const m of text.matchAll(re)) {
    const km = Number(m[1]!.replace(/[.\s]/g, ""));
    if (!Number.isFinite(km) || km < 10 || km > 1_999_999) continue;
    candidates.push({ km, unit: Boolean(m[2]) });
  }
  const min = range.min ?? 0;
  const max = range.max ?? Infinity;
  // Übergabe nach der Abholung: höchstens ein paar Tausend km mehr
  const plausibleMax = range.min != null && range.max == null ? range.min + 5_000 : max;
  const fits = candidates.filter((c) => c.km >= min && c.km <= plausibleMax);
  if (fits.length === 0) return null;
  const withUnit = fits.filter((c) => c.unit);
  const pool = withUnit.length ? withUnit : fits;
  return Math.max(...pool.map((c) => c.km));
}
