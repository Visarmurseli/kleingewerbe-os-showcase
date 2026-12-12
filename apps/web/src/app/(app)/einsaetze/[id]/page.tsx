import type { Metadata } from "next";
import { formatEuro, utcToLocal } from "@kos/core";
import { and, asc, eq, sql } from "@kos/db";
import { customers, documentLines, documents, expenses, jobs } from "@kos/db/schema";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/confirm-button";
import { BackLink, buttonClass, LinkButton, Panel } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/lib/db";
import { type HandoverKind, KIND_SLUG, kindLabel } from "@/lib/handover-labels";
import { handoversForJob } from "@/lib/handovers";
import { jobBilling } from "@/lib/incomes";
import { isUuid } from "@/lib/ids";
import { formatDate } from "@/lib/invoices";
import { loadFormOptions } from "@/lib/options";
import { requireOrganization } from "@/lib/session";
import { deleteJob, updateJob } from "../actions";
import { startHandover } from "./protokoll/actions";
import { jobToValues } from "../defaults";
import { JobForm } from "../job-form";
import { Callout } from "@/components/states";
import { Flash } from "@/components/flash";

export const metadata: Metadata = { title: "Einsatz" };

export default async function EinsatzBearbeiten({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ausgabe?: string; protokoll?: string }>;
}) {
  const { id } = await params;
  const { ausgabe, protokoll } = await searchParams;
  if (!isUuid(id)) notFound();
  const { organization } = await requireOrganization();
  const [j] = await db.select().from(jobs).where(and(eq(jobs.id, id), eq(jobs.organizationId, organization.id)));
  if (!j) notFound();
  const [options, [customer], [draft], linked, protocols, billing] = await Promise.all([
    loadFormOptions(organization.id),
    db.select({ name: customers.name }).from(customers).where(eq(customers.id, j.customerId)),
    // Rechnungsentwurf, in dem der Einsatz gerade steht
    db.select({ id: documents.id }).from(documentLines).innerJoin(documents, eq(documents.id, documentLines.documentId))
      .where(and(eq(documentLines.jobId, j.id), eq(documents.organizationId, organization.id), eq(documents.kind, "invoice"), eq(documents.status, "draft"))).limit(1),
    // Ausgaben zu diesem Einsatz (Rückfahrt-Tickets und andere Auslagen) mit der Rechnung, auf der sie stehen
    db.select({
      e: expenses,
      doc: sql<{ id: string; number: string | null; status: string } | null>`(
        select json_build_object('id', d.id, 'number', d.number, 'status', d.status) from ${documentLines} dl join ${documents} d on d.id = dl.document_id
        where dl.expense_id = "expenses"."id" and d.status <> 'cancelled' limit 1)`,
    }).from(expenses)
      .where(and(eq(expenses.jobId, j.id), eq(expenses.organizationId, organization.id), sql`${expenses.cancelledAt} is null`))
      .orderBy(asc(expenses.date), asc(expenses.createdAt)),
    handoversForJob(organization.id, j.id),
    // Abgerechnet: mit welcher Rechnung oder Gutschrift
    j.status === "invoiced" ? jobBilling(organization.id, j) : null,
  ]);
  const invoiced = j.status === "invoiced";
  const transfer = Boolean(j.fromLocation || j.toLocation || j.licensePlate);
  const protocol = (k: HandoverKind) => protocols.find((p) => p.h.kind === k) ?? null;
  const pickupKm = protocol("pickup")?.h.odometerKm;
  const deliveryKm = protocol("delivery")?.h.odometerKm;

  return (
    <main className="mx-auto max-w-3xl p-6">
      <BackLink href="/einsaetze">Einsätze</BackLink>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Einsatz {invoiced ? "(abgerechnet)" : "bearbeiten"}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {transfer && <LinkButton href={`/ausgaben/neu?einsatz=${j.id}`}>Rückfahrt als Ausgabe</LinkButton>}
          <LinkButton href={`/einsaetze/neu?von=${j.id}`}>Kopieren</LinkButton>
          {!invoiced && !draft && (
            <ConfirmButton action={deleteJob.bind(null, j.id)} label="Löschen" confirmLabel="Ja, löschen"
              question={protocols.length ? "Diesen Einsatz mit seinen Übergabeprotokollen löschen?" : "Diesen Einsatz löschen?"} />
          )}
        </div>
      </div>
      {ausgabe && (
        <Flash param="ausgabe">
          {ausgabe === "entwurf" && draft
            ? <>Rückfahrt gespeichert und gleich in den <Link href={`/rechnungen/${draft.id}`} className="link">Rechnungsentwurf</Link> an {customer?.name} übernommen.</>
            : ausgabe === "weiter"
              ? <>Rückfahrt gespeichert. Sie kommt beim Abrechnen als eigene Position mit auf die Rechnung an {customer?.name}.</>
              : <>Rückfahrt als Ausgabe gespeichert. Du findest sie unten und unter <Link href="/ausgaben" className="link">Ausgaben</Link>.</>}
        </Flash>
      )}
      {protokoll === "geloescht" && (
        <Flash param="protokoll">Protokoll gelöscht.</Flash>
      )}
      {invoiced && (
        <Callout tone="neutral" className="mb-4">
          Dieser Einsatz ist abgerechnet{billing && <> (<Link href={billing.href} className="link">{billing.label}</Link>)</>} und kann nicht mehr geändert werden. Für einen gleichen Auftrag: „Kopieren“.
        </Callout>
      )}
      {!invoiced && draft && (
        <Callout tone="neutral" className="mb-4">
          Der Einsatz steht im <Link href={`/rechnungen/${draft.id}`} className="link">Rechnungsentwurf</Link>. Änderungen hier wirken sich auf die Position dort nicht aus. Zum Löschen nimm ihn dort zuerst heraus.
        </Callout>
      )}
      {(transfer || protocols.length > 0) && (
        <div className="mb-6">
          <Panel title="Übergabeprotokolle">
            <ul className="-my-2 divide-y divide-neutral-100 text-sm">
              {(["pickup", "delivery"] as const).map((k) => {
                const p = protocol(k);
                const place = k === "pickup" ? j.fromLocation : j.toLocation;
                const href = `/einsaetze/${j.id}/protokoll/${KIND_SLUG[k]}`;
                return (
                  <li key={k} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                    <span className="min-w-0">
                      <span className="font-medium">{kindLabel(k)}</span>
                      {place && <span className="text-muted"> · {place}</span>}
                      {p && (
                        <span className="block text-xs text-muted">
                          {[
                            p.h.completedAt ? `abgeschlossen, ${formatDate(utcToLocal(p.h.at).date)} ${utcToLocal(p.h.at).time} Uhr` : "angefangen, noch nicht abgeschlossen",
                            p.h.odometerKm != null ? `${p.h.odometerKm.toLocaleString("de-DE")} km` : null,
                            p.h.fuel ? (p.h.fuel.startsWith("Akku") ? p.h.fuel : `Tank ${p.h.fuel}`) : null,
                            `${p.photos} ${p.photos === 1 ? "Foto" : "Fotos"}`,
                            p.h.completedAt ? (p.h.noDamage ? "keine Schäden" : "Schäden notiert") : null,
                          ].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {p?.h.completedAt && (
                        <a href={`${href}/pdf`} target="_blank" rel="noopener" className={buttonClass.small}>PDF</a>
                      )}
                      {p ? (
                        <Link href={href} className={buttonClass.small}>{p.h.completedAt ? "Ansehen" : "Weiter ausfüllen"}</Link>
                      ) : (
                        <form action={startHandover.bind(null, j.id, k)}>
                          <SubmitButton variant="small">{kindLabel(k)} protokollieren</SubmitButton>
                        </form>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            {pickupKm != null && deliveryKm != null && deliveryKm >= pickupKm && (
              <p className="mt-3 text-xs text-muted">Gefahren laut Protokollen: {(deliveryKm - pickupKm).toLocaleString("de-DE")} km</p>
            )}
          </Panel>
        </div>
      )}
      <fieldset disabled={invoiced}>
        <JobForm action={updateJob.bind(null, j.id)} jobId={j.id} options={options} submitLabel="Speichern" defaults={jobToValues(j)}
          ku={organization.taxMode === "kleinunternehmer"} />
      </fieldset>
      {linked.length > 0 && (
        <div className="mt-6">
          <Panel title="Ausgaben zu diesem Einsatz">
            <ul className="-my-2 divide-y divide-neutral-100">
              {linked.map(({ e, doc }) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm">
                  <Link href={`/ausgaben/${e.id}`} className="min-w-0 hover:underline">
                    {e.description || "Ausgabe"} <span className="text-muted">· {e.supplier}</span>
                  </Link>
                  <span className="flex items-baseline gap-3">
                    <span className="text-xs text-muted">
                      {doc ? (
                        <Link href={`/rechnungen/${doc.id}`} className="link">{doc.status === "draft" ? "im Rechnungsentwurf" : `auf Rechnung ${doc.number}`}</Link>
                      ) : !e.rebill ? "wird nicht weiterberechnet"
                        : invoiced ? "nicht mit abgerechnet"
                        : draft ? <Link href={`/rechnungen/${draft.id}`} className="link">im Rechnungsentwurf abgewählt</Link>
                        : "kommt mit auf die Rechnung"}
                    </span>
                    <span className="tabular-nums">{formatEuro(e.grossCents)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}
    </main>
  );
}
