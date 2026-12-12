import { randomBytes } from "node:crypto";
import { addDays, buildICalendar, type CalendarEvent, todayLocal } from "@kos/core";
import { and, asc, eq, gte, ne } from "@kos/db";
import { appointments, calendarFeeds, customers, type organizations } from "@kos/db/schema";
import { db } from "./db";
import { actionLabel, loadDeadlines } from "./deadlines";
import { orgTaxDeadlines } from "./tax-calendar";

/** So weit zurück stehen erledigte Termine noch im Abo. */
const PAST_DAYS = 90;

/** Geheimer Teil des Abo-Links: 32 Zufallsbytes, URL-tauglich. */
export const newFeedToken = () => randomBytes(32).toString("base64url");

export async function loadFeed(organizationId: string) {
  const [feed] = await db.select().from(calendarFeeds).where(eq(calendarFeeds.organizationId, organizationId));
  return feed ?? null;
}

/** Abo-Link zu einer Adresse der App, z. B. http://192.168.1.10:3000 */
export function feedUrl(origin: string, token: string) {
  return `${origin.replace(/\/$/, "")}/kalender/${token}.ics`;
}

/** Adresse, unter der die App gerade aufgerufen wird (für Links im Abo und auf der Einstellungsseite). */
export function originFrom(h: Headers): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || /^[\d.]+(:\d+)?$/.test(host) ? "http" : "https");
  return `${proto.split(",")[0]!.trim()}://${host}`;
}

/** Termine der Firma als iCalendar: abgesagte nicht, vergangene bis 90 Tage zurück. Dazu die Steuerfristen als ganztägige Einträge. */
export async function calendarIcs(org: typeof organizations.$inferSelect, origin: string): Promise<string> {
  const organizationId = org.id;
  const since = new Date(Date.now() - PAST_DAYS * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ a: appointments, customer: customers.name })
    .from(appointments)
    .leftJoin(customers, eq(appointments.customerId, customers.id))
    .where(and(eq(appointments.organizationId, organizationId), gte(appointments.startsAt, since), ne(appointments.status, "cancelled")))
    .orderBy(asc(appointments.startsAt));

  const events: CalendarEvent[] = rows.map(({ a, customer }) => ({
    uid: `termin-${a.id}@kleingewerbe-os`,
    summary: [a.status === "done" ? "✓" : null, a.title, customer ? `(${customer})` : null].filter(Boolean).join(" "),
    start: a.startsAt,
    end: a.endsAt,
    location: a.location,
    description: [
      customer ? `Kunde: ${customer}` : null,
      a.toLocation ? `Abholung: ${a.location ?? "–"}\nZiel: ${a.toLocation}` : null,
      a.notes,
      `In der App: ${origin}/termine/${a.id}`,
    ].filter(Boolean).join("\n\n"),
    url: `${origin}/termine/${a.id}`,
    updatedAt: a.updatedAt,
  }));

  const today = todayLocal();
  for (const d of await loadDeadlines(org.id, today)) {
    events.push({
      uid: `vertragsfrist-${d.id}-${d.dueOn}@kleingewerbe-os`, summary: `${actionLabel(d)}: ${d.title}`.replace(/ am:| bis:/, ":"), date: d.actionOn,
      description: [`${actionLabel(d)} ${d.actionOn.split("-").reverse().join(".")}`, d.note, `In der App: ${origin}/fristen`].filter(Boolean).join("\n\n"),
      url: `${origin}/fristen`, updatedAt: d.updatedAt,
    });
  }
  for (const d of orgTaxDeadlines(org, addDays(today, -PAST_DAYS), addDays(today, 550))) {
    events.push({ uid: `frist-${d.key}@kleingewerbe-os`, summary: `Frist: ${d.title}`, date: d.date, description: `${d.detail}\n\nIn der App: ${origin}/`, url: `${origin}/` });
  }

  return buildICalendar({ name: org.name, description: "Termine und Steuerfristen aus Kleingewerbe OS", refreshMinutes: 60, events });
}
