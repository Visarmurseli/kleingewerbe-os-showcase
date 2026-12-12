import { formatEuro, RECURRING_INTERVALS, type RecurringInterval } from "@kos/core";
import { and, desc, eq } from "@kos/db";
import { customers, documents, recurringInvoices } from "@kos/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/confirm-button";
import { BackLink, Panel } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { DOC_STATUS_LABEL, formatDate } from "@/lib/invoices";
import { createDueRecurringDrafts, recurringSum } from "@/lib/recurring";
import { requireOrganization } from "@/lib/session";
import { deleteRecurring, toggleRecurring, updateRecurring } from "../actions";
import { RecurringForm } from "../recurring-form";
import { Callout, StatusPill } from "@/components/states";

export const metadata: Metadata = { title: "Abo-Rechnung" };

export default async function Abo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ neu?: string }> }) {
  const [{ id }, { neu }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const { user, organization } = await requireOrganization();
  // Ist der erste Stichtag heute, entsteht der Entwurf gleich hier
  await createDueRecurringDrafts(organization, user.id);
  const [row] = await db.select({ r: recurringInvoices, customer: customers }).from(recurringInvoices)
    .innerJoin(customers, eq(recurringInvoices.customerId, customers.id))
    .where(and(eq(recurringInvoices.id, id), eq(recurringInvoices.organizationId, organization.id)));
  if (!row) notFound();
  const { r, customer } = row;
  const docs = await db.select({
    id: documents.id, number: documents.number, status: documents.status, serviceFrom: documents.serviceFrom, serviceTo: documents.serviceTo,
    grossCents: documents.grossCents,
  }).from(documents)
    .where(and(eq(documents.recurringId, r.id), eq(documents.organizationId, organization.id)))
    .orderBy(desc(documents.createdAt))
    .limit(24);
  const ku = organization.taxMode === "kleinunternehmer";
  const ended = !r.active && r.endDate != null && r.nextDate > r.endDate;
  const interval = RECURRING_INTERVALS[r.intervalMonths as RecurringInterval] ?? `alle ${r.intervalMonths} Monate`;
  const newDraft = docs.find((d) => d.status === "draft");

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <BackLink href="/rechnungen/abos">Abo-Rechnungen</BackLink>
      <div>
        <h1 className="page-title">{r.title}</h1>
        <p className="text-sm text-neutral-600">
          an <Link href={`/kunden/${customer.id}`} className="link">{customer.name}</Link> · {interval}
          <StatusPill tone={r.active ? "success" : "neutral"} className="ml-2">
            {r.active ? `Nächste am ${formatDate(r.nextDate)}` : ended ? "Beendet" : "Pausiert"}
          </StatusPill>
        </p>
      </div>
      {neu && (
        <Callout tone="success" role="status">
          Abo angelegt.{" "}
          {newDraft
            ? <>Der erste Entwurf ist schon da: <Link href={`/rechnungen/${newDraft.id}`} className="link">prüfen und abschicken</Link>.</>
            : <>Am {formatDate(r.nextDate)} findest du den Entwurf unter Rechnungen → Entwürfe und als Hinweis in der Übersicht.</>}
        </Callout>
      )}

      <Panel title="Positionen">
        <ul className="divide-y divide-neutral-100 text-sm">
          {r.lines.map((l, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[minmax(0,1fr)_auto_6rem]">
              <span className="whitespace-pre-line">{l.description}</span>
              <span className="text-right tabular-nums sm:order-last">{formatEuro(Math.round(l.quantity * l.unitPriceNetCents))}</span>
              <span className="text-xs tabular-nums text-neutral-600 sm:text-right sm:text-sm">{l.quantity.toLocaleString("de-DE")} {l.unit} × {formatEuro(l.unitPriceNetCents)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 border-t border-neutral-200 pt-3 text-right text-sm font-semibold">{ku ? "Gesamt" : "Netto"} {formatEuro(recurringSum(r.lines))}</p>
        <p className="mt-2 text-xs text-muted">
          Preis oder Text ändern: im nächsten Entwurf anpassen, speichern und dort „Positionen fürs Abo übernehmen“ tippen. Dann gilt die Änderung für alle weiteren Rechnungen.
        </p>
      </Panel>

      <Panel title="Rhythmus">
        <RecurringForm
          action={updateRecurring.bind(null, r.id)}
          submitLabel="Speichern"
          values={{
            title: r.title, intervalMonths: String(r.intervalMonths), nextDate: r.nextDate, endDate: r.endDate ?? "",
            inAdvance: r.inAdvance ? "voraus" : "nachhinein",
          }}
        />
      </Panel>

      <Panel title="Rechnungen aus diesem Abo">
        {docs.length === 0 ? (
          <p className="text-sm text-neutral-600">Noch keine. Der erste Entwurf entsteht am {formatDate(r.nextDate)}.</p>
        ) : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {docs.map((d) => (
              <li key={d.id}>
                <Link href={`/rechnungen/${d.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 hover:bg-neutral-50">
                  <span>
                    <span className="font-medium tabular-nums">{d.number ?? "Entwurf"}</span>
                    {d.serviceFrom && <span className="ml-2 text-neutral-600">{formatDate(d.serviceFrom)} bis {formatDate(d.serviceTo)}</span>}
                  </span>
                  <span className="tabular-nums">
                    {formatEuro(d.grossCents)} <StatusPill tone={d.status === "paid" ? "success" : "neutral"} className="ml-2">{DOC_STATUS_LABEL[d.status]}</StatusPill>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={r.active ? "Pausieren oder löschen" : "Fortsetzen oder löschen"}>
        <p className="mb-3 text-sm text-neutral-600">
          {r.active
            ? "Pausiert entstehen keine Entwürfe. Beim Fortsetzen werden verpasste Zeiträume nicht nachberechnet."
            : ended
              ? "Das Abo ist am Ende angekommen. Zum Weiterführen oben das Ende ändern oder leeren, dann fortsetzen."
              : "Beim Fortsetzen geht es mit dem nächsten Stichtag ab heute weiter; verpasste Zeiträume werden nicht nachberechnet."}
          {" "}Beim Löschen bleiben die schon angelegten Rechnungen erhalten.
        </p>
        <div className="flex flex-wrap gap-2">
          <form action={toggleRecurring.bind(null, r.id)}>
            <SubmitButton disabled={ended}>{r.active ? "Pausieren" : "Fortsetzen"}</SubmitButton>
          </form>
          <ConfirmButton action={deleteRecurring.bind(null, r.id)} label="Abo löschen" question="Abo wirklich löschen?" confirmLabel="Ja, löschen" />
        </div>
      </Panel>
    </main>
  );
}
