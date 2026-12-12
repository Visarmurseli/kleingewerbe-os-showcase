import { geocodeQuery } from "@kos/core";
import { eq } from "@kos/db";
import { routeSettings } from "@kos/db/schema";
import { db } from "./db";
import { open } from "./secret-box";

/**
 * Strecke und Fahrzeit mit openrouteservice (HeiGIT, Heidelberg). Der Dienst ist kostenlos, braucht aber einen
 * eigenen Schlüssel. Die Adressen gehen dafür an den Dienst, sonst nichts.
 * ORS_BASE_URL ersetzt die Adresse des Dienstes (für Tests mit einer Attrappe).
 */
const base = () => (process.env.ORS_BASE_URL ?? "https://api.heigit.org").replace(/\/+$/, "");

export const ROUTE_ATTRIBUTION = "© openrouteservice.org by HeiGIT | Kartendaten © OpenStreetMap-Mitwirkende";

export class RouteError extends Error {}

function statusText(status: number): string {
  if (status === 401 || status === 403) return "Der Schlüssel wird nicht angenommen. Bitte in Einstellungen → Strecke prüfen.";
  if (status === 429) return "Das Tageskontingent von openrouteservice ist aufgebraucht. Morgen geht es wieder.";
  if (status >= 500) return "openrouteservice antwortet gerade nicht. Bitte später noch einmal.";
  return `openrouteservice meldet einen Fehler (${status}).`;
}

async function call(url: string, init: RequestInit & { key: string }): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { Authorization: init.key, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new RouteError("openrouteservice ist nicht erreichbar. Besteht eine Internetverbindung?");
  }
  if (!res.ok) {
    // Ohne Weg zwischen den Punkten (z. B. Insel) meldet ORS 404 mit Code 2009/2010
    const body = (await res.json().catch(() => null)) as { error?: { code?: number } } | null;
    if (res.status === 404 && body?.error?.code && [2009, 2010].includes(body.error.code)) {
      throw new RouteError("Zwischen den beiden Orten gibt es keine Strecke mit dem Auto.");
    }
    throw new RouteError(statusText(res.status));
  }
  return res.json();
}

type Point = [number, number]; // [Länge, Breite]

async function search(key: string, text: string, country?: string): Promise<Point | null> {
  const q = new URLSearchParams({ text, size: "1", lang: "de", ...(country ? { "boundary.country": country } : {}) });
  const data = (await call(`${base()}/pelias/v1/search?${q}`, { key })) as { features?: { geometry?: { coordinates?: number[] } }[] };
  const c = data.features?.[0]?.geometry?.coordinates;
  return c && c.length >= 2 && c.every((n) => Number.isFinite(n)) ? [c[0]!, c[1]!] : null;
}

/** Erst in Deutschland suchen, dann überall (Überführungen nach Österreich, in die Schweiz …) */
async function geocode(key: string, address: string): Promise<Point | null> {
  const text = geocodeQuery(address);
  return (await search(key, text, "DE")) ?? (await search(key, text));
}

export type Route = { km: number; minutes: number };

// Kleiner Zwischenspeicher: dieselbe Strecke wird oft mehrmals abgefragt (Formular, Rückfahrt)
const cache = new Map<string, { at: number; route: Route }>();
const CACHE_MS = 30 * 24 * 3600 * 1000;

/** Strecke von A nach B mit dem Auto. Wirft RouteError mit einem Text für die Anzeige. */
export async function routeBetween(key: string, from: string, to: string): Promise<Route> {
  const id = `${from.trim().toLowerCase()}|${to.trim().toLowerCase()}`;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.route;
  const [a, b] = await Promise.all([geocode(key, from), geocode(key, to)]);
  if (!a) throw new RouteError(`„${from}“ wurde nicht gefunden. Mit Straße, PLZ und Ort klappt es am besten.`);
  if (!b) throw new RouteError(`„${to}“ wurde nicht gefunden. Mit Straße, PLZ und Ort klappt es am besten.`);
  const data = (await call(`${base()}/openrouteservice/v2/directions/driving-car`, {
    key,
    method: "POST",
    body: JSON.stringify({ coordinates: [a, b], units: "m" }),
  })) as { routes?: { summary?: { distance?: number; duration?: number } }[] };
  const s = data.routes?.[0]?.summary;
  if (!s || !Number.isFinite(s.distance)) throw new RouteError("openrouteservice hat keine Strecke geliefert.");
  const route = { km: Math.round((s.distance ?? 0) / 100) / 10, minutes: Math.round((s.duration ?? 0) / 60) };
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(id, { at: Date.now(), route });
  return route;
}

/** Prüft einen Schlüssel mit einer Ortssuche. null = in Ordnung, sonst der Fehlertext. */
export async function testRouteKey(key: string): Promise<string | null> {
  try {
    const p = await geocode(key, "Marktplatz, 71634 Ludwigsburg");
    return p ? null : "openrouteservice hat geantwortet, aber nichts gefunden. Bitte später noch einmal prüfen.";
  } catch (e) {
    return e instanceof RouteError ? e.message : "Unbekannter Fehler bei der Prüfung.";
  }
}

/** Gespeicherter Schlüssel der Firma oder null */
export async function routeKey(organizationId: string): Promise<string | null> {
  const [s] = await db.select({ enc: routeSettings.apiKeyEnc }).from(routeSettings).where(eq(routeSettings.organizationId, organizationId));
  return s?.enc ? open(s.enc) : null;
}
