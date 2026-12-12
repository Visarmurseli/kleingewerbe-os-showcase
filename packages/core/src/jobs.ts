import { type Cents, roundCents } from "./money";

export type JobQuantityInput = {
  unit: string;
  minutes?: number | null;
  breakMinutes?: number | null;
  kilometers?: number | null;
  quantity?: number | null;
};

/**
 * Menge für die Rechnung aus einem Einsatz:
 * Std → Arbeitszeit ohne Pause in Stunden (auf Viertelstunden aufgerundet),
 * km → gefahrene Kilometer, sonst die eingegebene Menge (Standard 1).
 */
export function jobQuantity(j: JobQuantityInput, roundToMinutes = 15): number {
  if (j.unit === "Std") {
    const worked = Math.max(0, (j.minutes ?? 0) - (j.breakMinutes ?? 0));
    const rounded = roundToMinutes > 0 ? Math.ceil(worked / roundToMinutes) * roundToMinutes : worked;
    return Math.round((rounded / 60) * 1000) / 1000;
  }
  if (j.unit === "km") return Math.max(0, j.kilometers ?? 0);
  return j.quantity ?? 1;
}

export function jobValue(quantity: number, unitPriceNet: Cents): Cents {
  return roundCents(quantity * unitPriceNet);
}

/** Ein früherer Einsatz mit Strecke und Preis, als Grundlage für einen Preisvorschlag */
export type PricedTrip = { km: number; priceCents: Cents; sameCustomer: boolean };

/**
 * Preisvorschlag für eine Fahrt aus früheren Fahrten: Median des Preises je km (beim selben Kunden, wenn es dort
 * mindestens zwei gibt, sonst über alle), mal Strecke, auf 5 € gerundet. null ohne passende Fahrten.
 */
export function suggestTripPrice(km: number, trips: PricedTrip[]): { priceCents: Cents; perKmCents: number; basis: number; sameCustomer: boolean } | null {
  if (!(km > 0)) return null;
  const valid = trips.filter((t) => t.km >= 5 && t.priceCents > 0);
  const own = valid.filter((t) => t.sameCustomer);
  const pool = own.length >= 2 ? own : valid;
  if (pool.length === 0) return null;
  const rates = pool.map((t) => t.priceCents / t.km).sort((a, b) => a - b);
  const mid = rates.length / 2;
  const median = rates.length % 2 ? rates[Math.floor(mid)]! : (rates[mid - 1]! + rates[mid]!) / 2;
  const priceCents = Math.max(500, Math.round((km * median) / 500) * 500);
  return { priceCents, perKmCents: Math.round(median), basis: pool.length, sameCustomer: pool === own };
}
