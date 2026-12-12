import type { Metadata } from "next";
import { todayLocal } from "@kos/core";
import { loadFormOptions } from "@/lib/options";
import { requireOrganization } from "@/lib/session";
import { createAppointment } from "../actions";
import { AppointmentForm } from "../appointment-form";
import { BackLink } from "@/components/form";

export const metadata: Metadata = { title: "Neuer Termin" };

export default async function NeuerTermin({ searchParams }: { searchParams: Promise<{ datum?: string; von?: string; kunde?: string }> }) {
  const { datum, von, kunde } = await searchParams;
  const { organization } = await requireOrganization();
  const options = await loadFormOptions(organization.id);
  const date = datum && /^\d{4}-\d{2}-\d{2}$/.test(datum) ? datum : todayLocal();
  // Aus dem Wochenraster: angeklickte Stunde, eine Stunde lang
  const hour = von && /^([01]\d|2[0-3]):00$/.test(von) ? Number(von.slice(0, 2)) : 9;
  const from = `${String(hour).padStart(2, "0")}:00`;
  const to = hour < 23 ? `${String(hour + 1).padStart(2, "0")}:00` : "23:59";
  return (
    <main className="mx-auto max-w-3xl p-6">
      <BackLink href="/termine">Termine</BackLink>
      <h1 className="mb-6 page-title">Neuer Termin</h1>
      <AppointmentForm action={createAppointment} options={options} submitLabel="Termin anlegen"
        defaults={{ date, from, to, customerId: kunde ?? "" }} />
    </main>
  );
}
