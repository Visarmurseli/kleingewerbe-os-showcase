import type { Metadata } from "next";
import { and, eq } from "@kos/db";
import { utcToLocal } from "@kos/core";
import { appointments, jobs } from "@kos/db/schema";
import { notFound } from "next/navigation";
import { BackLink, LinkButton, Panel, SecondaryButton } from "@/components/form";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { loadFormOptions } from "@/lib/options";
import { requireOrganization } from "@/lib/session";
import { setAppointmentStatus, updateAppointment } from "../actions";
import { AppointmentForm } from "../appointment-form";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Termin" };

export default async function TerminDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { organization } = await requireOrganization();
  const [a] = await db.select().from(appointments).where(and(eq(appointments.id, id), eq(appointments.organizationId, organization.id)));
  if (!a) notFound();
  const [options, linkedJobs] = await Promise.all([
    loadFormOptions(organization.id),
    db.select({ id: jobs.id, description: jobs.description }).from(jobs).where(eq(jobs.appointmentId, a.id)),
  ]);
  const start = utcToLocal(a.startsAt);
  const end = utcToLocal(a.endsAt);

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <BackLink href="/termine">Termine</BackLink>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">
            {a.status === "done" ? "Erledigt" : a.status === "cancelled" ? "Abgesagt" : "Geplant"}
          </p>
          <h1 className="page-title">{a.title}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {a.customerId && linkedJobs.length === 0 && a.status !== "cancelled" && (
            <LinkButton href={`/einsaetze/neu?termin=${a.id}`} primary>Einsatz erfassen</LinkButton>
          )}
          {a.status === "planned" ? (
            <form action={setAppointmentStatus.bind(null, a.id, "cancelled")}><SecondaryButton>Absagen</SecondaryButton></form>
          ) : (
            <form action={setAppointmentStatus.bind(null, a.id, "planned")}><SecondaryButton>Wieder planen</SecondaryButton></form>
          )}
        </div>
      </div>

      {linkedJobs.length > 0 && (
        <Callout tone="success">
          Einsatz erfasst: {linkedJobs.map((j) => <a key={j.id} href={`/einsaetze/${j.id}`} className="link">{j.description}</a>)}
        </Callout>
      )}

      <Panel title="Termin bearbeiten">
        <AppointmentForm action={updateAppointment.bind(null, a.id)} options={options} submitLabel="Speichern"
          defaults={{ customerId: a.customerId, title: a.title, date: start.date, from: start.time, to: end.time,
            addressId: a.addressId, location: a.addressId ? "" : a.location, toLocation: a.toLocation, serviceId: a.serviceId, notes: a.notes }} />
      </Panel>
    </main>
  );
}
