import type { Metadata } from "next";
import { parseDamageMarks, utcToLocal } from "@kos/core";
import { and, eq } from "@kos/db";
import { customers, jobs } from "@kos/db/schema";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/confirm-button";
import { DamageList, SketchSvg } from "@/components/damage-sketch";
import { BackLink, LinkButton } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/lib/db";
import { counterpartLabel, HANDOVER_ITEMS, KIND_SLUG, kindFromSlug, kindLabel, pickupDamages } from "@/lib/handover-labels";
import { type Handover, loadHandover } from "@/lib/handovers";
import { isUuid } from "@/lib/ids";
import { customerMailAddress, handoverMails, handoverMailText } from "@/lib/handover-mail";
import { formatDate } from "@/lib/invoices";
import { loadSmtp } from "@/lib/mail";
import { requireOrganization } from "@/lib/session";
import { SendMail } from "../../../../rechnungen/send-mail";
import { deleteHandover, saveHandover, sendHandoverMail, startHandover } from "../actions";
import { HandoverForm, type HandoverFormValues } from "../handover-form";
import { HandoverPhotos } from "../photos";
import { Callout } from "@/components/states";
import { Flash } from "@/components/flash";

export const metadata: Metadata = { title: "Übergabeprotokoll" };

const standard = HANDOVER_ITEMS as readonly string[];
const km = (n: number) => `${n.toLocaleString("de-DE")} km`;
const when = (d: Date) => {
  const l = utcToLocal(d);
  return `${formatDate(l.date)}, ${l.time} Uhr`;
};

function toValues(h: Handover, mailTo: string | null): HandoverFormValues {
  const local = utcToLocal(h.at);
  const akku = h.fuel?.match(/^Akku (\d+) %$/);
  return {
    date: local.date,
    time: local.time,
    place: h.place ?? "",
    vehicle: h.vehicle ?? "",
    licensePlate: h.licensePlate ?? "",
    vin: h.vin ?? "",
    odometerKm: h.odometerKm != null ? String(h.odometerKm) : "",
    fuel: akku ? "" : (h.fuel ?? ""),
    charge: akku ? akku[1]! : "",
    keys: h.keys != null ? String(h.keys) : "",
    items: h.items.filter((i) => standard.includes(i)),
    itemsOther: h.items.filter((i) => !standard.includes(i)).join(", "),
    conditions: h.conditions,
    damage: h.noDamage ? "none" : h.damages || h.damageMarks.length ? "some" : "",
    damages: h.damages ?? "",
    damageMarks: parseDamageMarks(h.damageMarks) ?? [],
    notes: h.notes ?? "",
    counterpartName: h.counterpartName ?? "",
    counterpartSignature: h.counterpartSignature ?? "",
    driverName: h.driverName ?? "",
    driverSignature: h.driverSignature ?? "",
    signedOnPaper: h.signedOnPaper,
    sendMail: Boolean(mailTo),
    mailTo: mailTo ?? "",
  };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 py-2 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

export default async function Protokoll({ params, searchParams }: {
  params: Promise<{ id: string; art: string }>;
  searchParams: Promise<{ abgeschlossen?: string; mail?: string; grund?: string }>;
}) {
  const { id, art } = await params;
  const { abgeschlossen, mail, grund } = await searchParams;
  const kind = kindFromSlug(art);
  if (!isUuid(id) || !kind) notFound();
  const { organization } = await requireOrganization();
  const [row] = await db.select({ job: jobs, customer: customers.name }).from(jobs)
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(and(eq(jobs.id, id), eq(jobs.organizationId, organization.id)));
  if (!row) notFound();
  const { job, customer } = row;
  const [data, other, smtp, mailTo] = await Promise.all([
    loadHandover(organization.id, id, kind),
    loadHandover(organization.id, id, kind === "pickup" ? "delivery" : "pickup"),
    loadSmtp(organization.id),
    customerMailAddress(organization.id, job.customerId),
  ]);
  const route = [job.fromLocation, job.toLocation].filter(Boolean).join(" → ");
  const heading = (
    <>
      <BackLink href={`/einsaetze/${id}`}>Einsatz</BackLink>
      <h1 className="page-title">Protokoll {kindLabel(kind)}</h1>
      <p className="mt-1 mb-6 text-sm text-neutral-600">
        {[customer, formatDate(job.date), route, job.licensePlate].filter(Boolean).join(" · ")}
      </p>
    </>
  );

  if (!data) {
    return (
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        {heading}
        <form action={startHandover.bind(null, id, kind)} className="rounded-lg border border-dashed border-neutral-300 bg-surface p-6 text-center">
          <p className="mb-4 text-sm text-neutral-600">
            Noch kein Protokoll für die {kindLabel(kind)}. Darin hältst du km-Stand, Tank, Schäden mit Fotos und die Unterschriften fest.
          </p>
          <SubmitButton variant="primary">Protokoll beginnen</SubmitButton>
        </form>
      </main>
    );
  }

  const { h, photos } = data;
  const otherKm = other?.h.odometerKm ?? null;

  if (!h.completedAt) {
    return (
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        {heading}
        <HandoverForm
          action={saveHandover.bind(null, h.id)}
          handoverId={h.id}
          kind={kind}
          initial={toValues(h, smtp ? mailTo : null)}
          mailConfigured={Boolean(smtp)}
          photos={photos.map((p) => ({ id: p.id, name: p.name }))}
          otherKm={otherKm}
          prefilledFromPickup={kind === "delivery" && (
            (Boolean(other?.h.damages) && h.damages === pickupDamages(other!.h.damages!)) || h.damageMarks.some((m) => m.before))}
        />
        <div className="mt-8 border-t border-neutral-200 pt-4">
          <ConfirmButton action={deleteHandover.bind(null, h.id)} label="Protokoll verwerfen" question="Dieses Protokoll mit allen Fotos löschen?" confirmLabel="Ja, löschen" variant="link" />
        </div>
      </main>
    );
  }

  const driven = h.odometerKm != null && otherKm != null ? (kind === "delivery" ? h.odometerKm - otherKm : otherKm - h.odometerKm) : null;
  const marks = parseDamageMarks(h.damageMarks) ?? [];
  const sent = await handoverMails(organization.id, h.id);
  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-6">
      {heading}
      {abgeschlossen && (
        <Flash param="abgeschlossen">
          Protokoll abgeschlossen. {kind === "pickup" && !other ? "Bei der Übergabe am Ziel legst du das zweite Protokoll an." : "Es steht als PDF bereit."}
        </Flash>
      )}
      {mail === "ok" && (
        <Flash param="mail">Das PDF ist per E-Mail an {mailTo ?? "den Kunden"} verschickt.</Flash>
      )}
      {mail === "fehler" && (
        <Callout tone="danger" role="alert" className="mb-4">
          Das Protokoll ist abgeschlossen, aber die E-Mail ging nicht raus{grund ? `: ${grund}` : "."} Unten kannst du sie noch einmal schicken.
        </Callout>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <a href={`/einsaetze/${id}/protokoll/${KIND_SLUG[kind]}/pdf`} target="_blank" rel="noopener"
          className="btn-primary">PDF öffnen</a>
        {kind === "pickup" && !other && <LinkButton href={`/einsaetze/${id}/protokoll/uebergabe`}>Übergabe protokollieren</LinkButton>}
      </div>
      <section className="card px-4 py-2 text-sm">
        <dl className="divide-y divide-neutral-100">
          <Row label="Zeitpunkt">{when(h.at)}</Row>
          {h.place && <Row label="Ort">{h.place}</Row>}
          <Row label="Fahrzeug">{[h.vehicle, h.licensePlate, h.vin ? `FIN ${h.vin}` : null].filter(Boolean).join(" · ") || "–"}</Row>
          <Row label="km-Stand">
            {h.odometerKm != null ? km(h.odometerKm) : "–"}
            {driven != null && driven >= 0 && <span className="text-muted"> · {km(driven)} {kind === "delivery" ? "seit der Abholung" : "bis zur Übergabe"}</span>}
          </Row>
          <Row label="Tank">{h.fuel ?? "–"}</Row>
          {h.keys != null && <Row label="Schlüssel">{h.keys}</Row>}
          {h.items.length > 0 && <Row label="Beim Fahrzeug">{h.items.join(", ")}</Row>}
          <Row label="Schäden">
            {h.noDamage ? "Keine sichtbaren Schäden" : marks.length === 0 ? (h.damages ?? "–") : (
              <div className="space-y-3">
                <SketchSvg marks={marks} className="w-full max-w-sm rounded-lg border border-neutral-200 bg-white" />
                <DamageList marks={marks} />
                {h.damages && <p>{h.damages}</p>}
              </div>
            )}
          </Row>
          {h.conditions.length > 0 && <Row label="Sichtprüfung erschwert">{h.conditions.join(", ")}</Row>}
          {h.notes && <Row label="Bemerkungen">{h.notes}</Row>}
        </dl>
      </section>
      <section className="mt-4 card p-4">
        <h2 className="mb-3 font-medium">Fotos</h2>
        <HandoverPhotos handoverId={h.id} photos={photos.map((p) => ({ id: p.id, name: p.name }))} editable={false} />
      </section>
      <section className="mt-4 card p-4 text-sm">
        <h2 className="mb-3 font-medium">Unterschriften</h2>
        {h.signedOnPaper && <p className="mb-3 text-neutral-600">Auf einem Papierprotokoll unterschrieben, das Foto liegt bei den Fotos.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { label: counterpartLabel(kind), name: h.counterpartName, sig: h.counterpartSignature },
            { label: "Fahrer", name: h.driverName, sig: h.driverSignature },
          ].map((s) => (
            <div key={s.label}>
              <p className="text-muted">{s.label}</p>
              {s.sig && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.sig} alt={`Unterschrift ${s.name ?? s.label}`} className="mt-1 h-24 w-full rounded-md border border-neutral-200 object-contain" />
              )}
              <p className="mt-1">{s.name ?? "–"}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted">Abgeschlossen am {when(h.completedAt)}.</p>
      </section>
      <section className="mt-4 card p-4 text-sm">
        <h2 className="mb-3 font-medium">Per E-Mail</h2>
        {sent.length > 0 && (
          <ul className="mb-3 space-y-0.5 text-neutral-600">
            {sent.map((m, i) => <li key={i}>Verschickt an {m.to} am {when(m.at)}</li>)}
          </ul>
        )}
        <SendMail action={sendHandoverMail.bind(null, h.id)} configured={Boolean(smtp)} defaultTo={mailTo ?? ""} xmlAvailable={false}
          options={[{ value: "handover", label: "Protokoll", ...handoverMailText(organization, h) }]} />
      </section>
      <div className="mt-8 border-t border-neutral-200 pt-4">
        <ConfirmButton action={deleteHandover.bind(null, h.id)} label="Protokoll löschen" question="Dieses abgeschlossene Protokoll mit allen Fotos und Unterschriften löschen?" confirmLabel="Ja, löschen" variant="link" />
      </div>
    </main>
  );
}
