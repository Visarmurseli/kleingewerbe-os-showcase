import type { Metadata } from "next";
import { and, eq } from "@kos/db";
import { formatEuro, jobValue, todayLocal, utcToLocal } from "@kos/core";
import { appointments, jobs } from "@kos/db/schema";
import Link from "next/link";
import { BackLink } from "@/components/form";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { loadFormOptions } from "@/lib/options";
import { requireOrganization } from "@/lib/session";
import { createJob } from "../actions";
import { euroInput, isTransferService, nextJobValues } from "../defaults";
import { NewJob } from "./new-job";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Einsatz erfassen" };

export default async function NeuerEinsatz({
  searchParams,
}: {
  searchParams: Promise<{ termin?: string; kunde?: string; von?: string; gespeichert?: string; zurueck?: string; auftrag?: string }>;
}) {
  const { termin, kunde, von, gespeichert, zurueck, auftrag } = await searchParams;
  // Aus der Ansicht „Heute“ gekommen: nach dem Speichern dorthin zurück
  const fromToday = zurueck === "heute";
  const { organization } = await requireOrganization();
  const options = await loadFormOptions(organization.id);
  const today = todayLocal();
  let defaults: Record<string, string> = { date: today, unit: "Std", customerId: kunde && isUuid(kunde) ? kunde : "" };
  let saved: { id: string; text: string; customer: string; value: number; transfer: boolean } | null = null;
  let copied = false;

  if (von && isUuid(von)) {
    // Muster: der eben gespeicherte Einsatz („nächsten erfassen“) oder ein kopierter
    const [j] = await db.select().from(jobs).where(and(eq(jobs.id, von), eq(jobs.organizationId, organization.id)));
    if (j) {
      copied = true;
      defaults = nextJobValues(j, { sameDay: gespeichert === "1", today });
      if (gespeichert === "1") {
        const plate = j.licensePlate ? ` (${j.licensePlate})` : "";
        saved = {
          id: j.id, text: `${j.description}${plate}`, customer: options.customers.find((c) => c.id === j.customerId)?.name ?? "",
          value: jobValue(j.quantity, j.unitPriceNetCents), transfer: Boolean(j.fromLocation || j.toLocation || j.licensePlate),
        };
      }
    }
  } else if (termin && isUuid(termin)) {
    const [a] = await db.select().from(appointments).where(and(eq(appointments.id, termin), eq(appointments.organizationId, organization.id)));
    if (a) {
      const s = options.services.find((x) => x.id === a.serviceId);
      const c = options.customers.find((x) => x.id === a.customerId);
      Object.assign(defaults, {
        appointmentId: a.id,
        customerId: a.customerId ?? "",
        date: utcToLocal(a.startsAt).date,
        timeFrom: utcToLocal(a.startsAt).time,
        timeTo: utcToLocal(a.endsAt).time,
        description: s?.name ?? a.title,
        serviceId: s?.id ?? "",
        unit: s?.unit ?? "Std",
        unitPrice: s
          ? euroInput(s.unit === "Std" && c?.hourlyRateCents != null ? c.hourlyRateCents : s.priceNetCents)
          : c?.hourlyRateCents != null ? euroInput(c.hourlyRateCents) : "",
      });
      if (s && s.unit !== "Std") {
        defaults.timeFrom = "";
        defaults.timeTo = "";
      }
      // Überführung (nach Leistung, Titel oder weil ein Zielort eingetragen ist): Ort des Termins ist der Abholort
      if (a.toLocation || isTransferService(s?.name) || isTransferService(a.title)) {
        const place = a.location || options.addresses.find((x) => x.id === a.addressId)?.text;
        if (place) defaults.fromLocation = place;
        if (a.toLocation) defaults.toLocation = a.toLocation;
        defaults.showTransfer = "1";
      }
    }
  }

  if (fromToday) defaults.returnTo = "/heute";

  return (
    <main className="mx-auto max-w-3xl p-6">
      {fromToday ? <BackLink href="/heute">Heute</BackLink> : <BackLink href="/einsaetze">Einsätze</BackLink>}
      {saved && (
        <Callout tone="success" role="status" className="mb-4">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <p className="min-w-0">
            Gespeichert: {saved.text}{saved.customer && <> für {saved.customer}</>}, {formatEuro(saved.value)}.
            Kunde, Leistung und Preis sind für den nächsten schon eingetragen.
          </p>
          <span className="flex shrink-0 flex-wrap gap-x-4">
            {saved.transfer && <Link href={`/ausgaben/neu?einsatz=${saved.id}`} className="link">Rückfahrt als Ausgabe</Link>}
            <Link href="/einsaetze" className="link">Fertig, zur Liste</Link>
          </span>
          </div>
        </Callout>
      )}
      <h1 className="mb-6 page-title">{saved ? "Nächsten Einsatz erfassen" : copied ? "Einsatz kopieren" : "Einsatz erfassen"}</h1>
      {/* key: nach „nächsten erfassen“ ein frisches Formular mit den neuen Vorgaben */}
      <NewJob formKey={`${von ?? ""}-${termin ?? ""}-${kunde ?? ""}-${zurueck ?? ""}`} action={createJob} options={options} defaults={defaults}
        ku={organization.taxMode === "kleinunternehmer"} allowImport={!termin && (!copied || gespeichert === "1")} importOpen={auftrag === "1"} />
    </main>
  );
}
