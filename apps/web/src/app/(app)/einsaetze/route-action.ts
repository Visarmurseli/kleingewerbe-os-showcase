"use server";
import { formatDriveTime, type PricedTrip, suggestTripPrice } from "@kos/core";
import { and, desc, eq, sql } from "@kos/db";
import { jobs, routeSettings } from "@kos/db/schema";
import { db } from "@/lib/db";
import { RouteError, routeBetween, routeKey } from "@/lib/routing";
import { requireOrganization } from "@/lib/session";

export type RouteResult =
  | { error: string }
  | { km: number; minutes: number; driveTime: string; suggestion: ReturnType<typeof suggestTripPrice> };

/** Frühere Fahrten mit Strecke und Preis (die letzten 100), für den Preisvorschlag */
async function pricedTrips(organizationId: string, customerId: string | null, exceptJobId: string | null): Promise<PricedTrip[]> {
  const rows = await db
    .select({ km: sql<string>`${jobs.kilometers}`, quantity: jobs.quantity, unitPrice: jobs.unitPriceNetCents, customerId: jobs.customerId })
    .from(jobs)
    .where(and(
      eq(jobs.organizationId, organizationId),
      sql`${jobs.kilometers} > 0 and ${jobs.fromLocation} is not null and ${jobs.toLocation} is not null`,
      exceptJobId ? sql`${jobs.id} <> ${exceptJobId}` : undefined,
    ))
    .orderBy(desc(jobs.date))
    .limit(100);
  return rows.map((r) => ({ km: Number(r.km), priceCents: Math.round(r.quantity * r.unitPrice), sameCustomer: !!customerId && r.customerId === customerId }));
}

/** „Strecke berechnen“ im Einsatz-Formular: km, Fahrzeit und ein Preisvorschlag aus früheren Fahrten */
export async function calculateRoute(input: { from: string; to: string; customerId?: string; jobId?: string }): Promise<RouteResult> {
  const { organization } = await requireOrganization();
  const from = input.from.trim().slice(0, 300);
  const to = input.to.trim().slice(0, 300);
  if (!from || !to) return { error: "Bitte Abholort und Zielort eintragen." };
  const key = await routeKey(organization.id);
  if (!key) return { error: "Für die Strecke fehlt der Schlüssel (Einstellungen → Strecke)." };
  try {
    const r = await routeBetween(key, from, to);
    const uuid = /^[0-9a-f-]{36}$/i;
    const trips = await pricedTrips(organization.id, input.customerId && uuid.test(input.customerId) ? input.customerId : null,
      input.jobId && uuid.test(input.jobId) ? input.jobId : null);
    await db.update(routeSettings).set({ lastError: null })
      .where(and(eq(routeSettings.organizationId, organization.id), sql`${routeSettings.lastError} is not null`));
    return { km: r.km, minutes: r.minutes, driveTime: formatDriveTime(r.minutes), suggestion: suggestTripPrice(r.km, trips) };
  } catch (e) {
    if (!(e instanceof RouteError)) throw e;
    // Schlüssel- und Kontingentfehler auch in den Einstellungen zeigen
    if (/Schlüssel|Kontingent/.test(e.message)) {
      await db.update(routeSettings).set({ lastError: e.message, updatedAt: new Date() }).where(eq(routeSettings.organizationId, organization.id));
    }
    return { error: e.message };
  }
}
