import { addDays, localToUtc, utcToLocal } from "@kos/core";
import { and, asc, eq, gte, inArray, lt, ne, sql } from "@kos/db";
import { appointments, contacts, customers, handovers, jobs } from "@kos/db/schema";
import { db } from "./db";

/** Stand eines Übergabeprotokolls: noch keins, angefangen, abgeschlossen */
export type ProtocolState = "none" | "open" | "done";

/** Ein Punkt auf der Tagesliste: ein Termin (mit oder ohne Einsatz) oder ein Einsatz ohne Termin. */
export type Stop = {
  key: string;
  /** "08:00" oder null, wenn keine Uhrzeit bekannt ist */
  time: string | null;
  timeTo: string | null;
  title: string;
  customer: { id: string; name: string; phone: string | null } | null;
  /** Abholort oder Ort des Termins */
  from: string | null;
  to: string | null;
  plate: string | null;
  notes: string | null;
  appointment: { id: string; status: "planned" | "done" | "cancelled" } | null;
  job: { id: string; transfer: boolean; pickup: ProtocolState; delivery: ProtocolState } | null;
  done: boolean;
};

/** Abholzeit aus der Notiz, die „Auftrag aus E-Mail“ schreibt („Abholung ab 08:00 Uhr“) */
export function timeFromNote(note: string | null | undefined): string | null {
  const m = note?.match(/\bab (\d{1,2}):(\d{2}) Uhr/);
  return m ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

/** Telefonnummer für einen tel:-Link: nur +, Ziffern */
export function telHref(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
  return digits.replace(/\D/g, "").length >= 5 ? `tel:${digits}` : null;
}

/** Alle Termine und Einsätze eines Tages, nach Uhrzeit sortiert. Abgesagte Termine fehlen. */
export async function loadDay(organizationId: string, day: string): Promise<Stop[]> {
  const [appts, dayJobs] = await Promise.all([
    db.select({ a: appointments, customer: customers.name, customerPhone: customers.phone })
      .from(appointments)
      .leftJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(
        eq(appointments.organizationId, organizationId),
        gte(appointments.startsAt, localToUtc(day, "00:00")),
        lt(appointments.startsAt, localToUtc(addDays(day, 1), "00:00")),
        ne(appointments.status, "cancelled"),
      ))
      .orderBy(asc(appointments.startsAt)),
    db.select({ j: jobs, customer: customers.name, customerPhone: customers.phone })
      .from(jobs)
      .innerJoin(customers, eq(customers.id, jobs.customerId))
      .where(and(eq(jobs.organizationId, organizationId), eq(jobs.date, day)))
      .orderBy(asc(jobs.createdAt)),
  ]);

  // Einsätze, die aus einem Termin dieses Tages entstanden sind, gehören zu diesem Termin
  const apptIds = appts.map((r) => r.a.id);
  const linkedJobs = apptIds.length
    ? await db.select({ j: jobs, customer: customers.name, customerPhone: customers.phone })
      .from(jobs)
      .innerJoin(customers, eq(customers.id, jobs.customerId))
      .where(and(eq(jobs.organizationId, organizationId), inArray(jobs.appointmentId, apptIds)))
      .orderBy(asc(jobs.createdAt))
    : [];
  const jobByAppt = new Map<string, (typeof linkedJobs)[number]>();
  for (const r of linkedJobs) if (r.j.appointmentId && !jobByAppt.has(r.j.appointmentId)) jobByAppt.set(r.j.appointmentId, r);
  const usedJobs = new Set([...jobByAppt.values()].map((r) => r.j.id));

  const allJobIds = [...new Set([...linkedJobs, ...dayJobs].map((r) => r.j.id))];
  const customerIds = [...new Set([...appts.map((r) => r.a.customerId), ...dayJobs.map((r) => r.j.customerId)].filter((x): x is string => Boolean(x)))];
  const [protocols, contactPhones] = await Promise.all([
    allJobIds.length
      ? db.select({ jobId: handovers.jobId, kind: handovers.kind, completedAt: handovers.completedAt }).from(handovers)
        .where(and(eq(handovers.organizationId, organizationId), inArray(handovers.jobId, allJobIds)))
      : [],
    customerIds.length
      ? db.select({ customerId: contacts.customerId, phone: contacts.phone }).from(contacts)
        .where(and(eq(contacts.organizationId, organizationId), inArray(contacts.customerId, customerIds), sql`coalesce(${contacts.phone}, '') <> ''`))
        .orderBy(asc(contacts.createdAt))
      : [],
  ]);
  const state = (jobId: string, kind: "pickup" | "delivery"): ProtocolState => {
    const p = protocols.find((x) => x.jobId === jobId && x.kind === kind);
    return !p ? "none" : p.completedAt ? "done" : "open";
  };
  const phoneOf = (customerId: string | null, own: string | null) =>
    own?.trim() || contactPhones.find((c) => c.customerId === customerId)?.phone?.trim() || null;
  const jobView = (j: typeof jobs.$inferSelect) => ({
    id: j.id,
    transfer: Boolean(j.fromLocation || j.toLocation || j.licensePlate),
    pickup: state(j.id, "pickup"),
    delivery: state(j.id, "delivery"),
  });

  const stops: Stop[] = [];
  for (const { a, customer, customerPhone } of appts) {
    const linked = jobByAppt.get(a.id);
    const j = linked?.j;
    const job = j ? jobView(j) : null;
    const start = utcToLocal(a.startsAt);
    const end = utcToLocal(a.endsAt);
    stops.push({
      key: `a-${a.id}`,
      time: start.time,
      timeTo: end.date === start.date && end.time !== start.time ? end.time : null,
      title: a.title,
      customer: a.customerId && customer ? { id: a.customerId, name: customer, phone: phoneOf(a.customerId, customerPhone) } : null,
      from: j?.fromLocation || a.location,
      to: j?.toLocation || a.toLocation,
      plate: j?.licensePlate ?? null,
      notes: [a.notes, j?.note].filter(Boolean).join("\n") || null,
      appointment: { id: a.id, status: a.status },
      job,
      done: job ? isDone(job) : a.status === "done",
    });
  }
  for (const { j, customer, customerPhone } of dayJobs) {
    if (usedJobs.has(j.id)) continue;
    const job = jobView(j);
    stops.push({
      key: `j-${j.id}`,
      time: j.timeFrom ?? timeFromNote(j.note),
      timeTo: j.timeFrom ? j.timeTo : null,
      title: j.description,
      customer: { id: j.customerId, name: customer, phone: phoneOf(j.customerId, customerPhone) },
      from: j.fromLocation,
      to: j.toLocation,
      plate: j.licensePlate,
      notes: j.note,
      appointment: null,
      job,
      done: isDone(job),
    });
  }
  // Ohne Uhrzeit ans Ende, sonst nach Uhrzeit
  return stops.sort((x, y) => (x.time ?? "99:99").localeCompare(y.time ?? "99:99"));
}

/** Überführung: fertig, wenn die Übergabe abgeschlossen ist. Andere Einsätze sind mit dem Erfassen erledigt. */
function isDone(job: { transfer: boolean; delivery: ProtocolState }) {
  return job.transfer ? job.delivery === "done" : true;
}
