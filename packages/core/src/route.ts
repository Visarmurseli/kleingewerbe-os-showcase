/**
 * Adresse für die Ortssuche: Firmen- oder Personennamen vor Straße und PLZ verwirren die Suche.
 * „Autohaus Müller GmbH, Stuttgarter Str. 100, 71638 Ludwigsburg“ → „Stuttgarter Str. 100, 71638 Ludwigsburg“.
 */
export function geocodeQuery(address: string): string {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  const plz = parts.findIndex((p) => /\b\d{5}\b/.test(p));
  if (plz >= 2) return parts.slice(plz - 1).join(", ");
  return parts.join(", ");
}

/** Fahrzeit lesbar: „45 Min“, „2 Std 25 Min“ */
export function formatDriveTime(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  const h = Math.floor(m / 60);
  return h ? `${h} Std${m % 60 ? ` ${m % 60} Min` : ""}` : `${m} Min`;
}

/** Link zur Strecke in Google Maps, wenn die App selbst nicht rechnen kann */
export function directionsUrl(from: string, to: string): string {
  const q = new URLSearchParams({ api: "1", origin: from, destination: to, travelmode: "driving" });
  return `https://www.google.com/maps/dir/?${q}`;
}
