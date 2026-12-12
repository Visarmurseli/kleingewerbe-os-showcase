import { and, asc, eq, sql } from "@kos/db";
import { addresses, customers, routeSettings, services } from "@kos/db/schema";
import { db } from "./db";

/** Auswahllisten für Formulare: aktive Kunden mit Adressen, aktive Leistungen, bisherige Orte aus Einsätzen und Terminen. */
export async function loadFormOptions(organizationId: string) {
  const [cs, as, ss, places, route] = await Promise.all([
    db
      .select({ id: customers.id, name: customers.name, number: customers.customerNumber, hourlyRateCents: customers.hourlyRateCents })
      .from(customers)
      .where(and(eq(customers.organizationId, organizationId), sql`${customers.archivedAt} is null`))
      .orderBy(asc(customers.name)),
    db
      .select({ id: addresses.id, customerId: addresses.customerId, kind: addresses.kind, label: addresses.label, street: addresses.street, postalCode: addresses.postalCode, city: addresses.city })
      .from(addresses)
      .where(eq(addresses.organizationId, organizationId)),
    db
      .select({ id: services.id, name: services.name, unit: services.unit, priceNetCents: services.priceNetCents, vatRate: services.vatRate })
      .from(services)
      .where(and(eq(services.organizationId, organizationId), eq(services.active, true)))
      .orderBy(asc(services.name)),
    // Orte aus früheren Einsätzen und Terminen als Vorschläge, die häufigsten zuerst
    db.execute<{ place: string }>(sql`
      select place from (
        select from_location as place, created_at from jobs where organization_id = ${organizationId} and from_location is not null
        union all
        select to_location as place, created_at from jobs where organization_id = ${organizationId} and to_location is not null
        union all
        select location as place, created_at from appointments where organization_id = ${organizationId} and location is not null and address_id is null
        union all
        select to_location as place, created_at from appointments where organization_id = ${organizationId} and to_location is not null
      ) p
      group by place
      order by count(*) desc, max(created_at) desc
      limit 50`),
    db.select({ id: routeSettings.id }).from(routeSettings)
      .where(and(eq(routeSettings.organizationId, organizationId), sql`${routeSettings.apiKeyEnc} is not null`)),
  ]);
  return {
    customers: cs,
    addresses: as.map((a) => ({ ...a, text: `${a.street}, ${a.postalCode} ${a.city}` })),
    services: ss,
    places: [...places].map((r) => r.place),
    /** Schlüssel für die Streckenberechnung hinterlegt */
    routeConfigured: route.length > 0,
  };
}

export type FormOptions = Awaited<ReturnType<typeof loadFormOptions>>;
