/** Geldbeträge werden immer als ganze Cent (Integer) gespeichert und gerechnet. */
export type Cents = number;

/** Kaufmännisch runden (half away from zero) auf ganze Cent. */
export function roundCents(value: number): Cents {
  const sign = value < 0 ? -1 : 1;
  // kleiner Epsilon-Ausgleich gegen Fließkomma-Fehler wie 1.005 * 100
  return sign * Math.round(Math.abs(value) + 1e-9);
}

export function eurosToCents(euros: number): Cents {
  return roundCents(euros * 100);
}

export function formatEuro(cents: Cents, locale = "de-DE"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(cents / 100);
}

/**
 * Liest eine Zahl so, wie Menschen sie eintippen: "29,90", "29.90", "1.234,56", "1,234.56", "1.234" (Tausenderpunkt),
 * "12,50 €". Gibt null zurück, wenn es keine Zahl ist.
 * Ein einzelner Punkt mit genau drei Ziffern dahinter ("1.500") gilt nach deutscher Lesart als Tausenderpunkt,
 * jeder andere Punkt als Komma: Wer auf einer englischen Handytastatur "29.90" tippt, meint 29,90 € und nicht 2.990 €.
 */
export function parseDecimal(raw: string): number | null {
  let s = raw.replace(/[€\s]|EUR/gi, "");
  let negative = false;
  if (s.startsWith("-") || s.startsWith("−")) { negative = true; s = s.slice(1); }
  else if (s.startsWith("+")) s = s.slice(1);
  if (!s) return null;
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", "."); // 1.234,56 und 29,90
  else if (lastComma >= 0) s = s.replace(/,/g, ""); // 1,234.56
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // 1.234 und 1.234.567
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return negative ? -n : n;
}
