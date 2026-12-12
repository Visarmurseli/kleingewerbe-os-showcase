import type { Metadata } from "next";
import { and, desc, eq, gte, lt, sql } from "@kos/db";
import { formatEuro, jobValue, todayLocal } from "@kos/core";
import { customers, documentLines, documents, jobs } from "@kos/db/schema";
import Link from "next/link";
import { LinkButton } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { createDraft } from "../rechnungen/actions";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";
import { plural } from "@/lib/text";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Einsätze" };

const dateFmt = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });
/** "2026-11" → "November 2026" */
const monthName = (ym: string) => monthFmt.format(new Date(`${ym}-01`));
/** "2026-11", +1 → "2026-12" */
const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + delta, 1)).toISOString().slice(0, 7);
};
/** Noch abzurechnende Einsätze erscheinen vollständig; diese Grenze greift nur in Ausnahmefällen. */
const OPEN_LIMIT = 1000;

export default async function Einsaetze({ searchParams }: { searchParams: Promise<{ status?: string; monat?: string }> }) {
  const { status, monat } = await searchParams;
  const { organization } = await requireOrganization();
  const filter = status === "abgerechnet" ? "invoiced" : status === "alle" ? null : "done";
  const base = and(eq(jobs.organizationId, organization.id), filter ? eq(jobs.status, filter) : undefined);

  // Abgerechnete und alle Einsätze monatsweise, standardmäßig der Monat des letzten Einsatzes.
  // Noch abzurechnende stehen immer vollständig da, damit Summe und „Rechnung erstellen“ stimmen.
  let month: string | null = null;
  let prevMonth: string | null = null;
  let nextMonth: string | null = null;
  if (filter !== "done") {
    const [range] = await db
      .select({ first: sql<string | null>`min(${jobs.date})::text`, last: sql<string | null>`max(${jobs.date})::text` })
      .from(jobs)
      .where(base);
    const first = range?.first?.slice(0, 7);
    const last = range?.last?.slice(0, 7);
    month = monat && /^\d{4}-(0[1-9]|1[0-2])$/.test(monat) ? monat : (last ?? todayLocal().slice(0, 7));
    if (first && month > first) prevMonth = shiftMonth(month, -1);
    if (last && month < last) nextMonth = shiftMonth(month, 1);
  }
  const monthLink = (m: string) => `/einsaetze?status=${status}&monat=${m}`;

  const rows = await db
    .select({
      job: jobs,
      customer: customers.name,
      // Steht der Einsatz schon in einem Rechnungsentwurf? Dann ist er unterwegs, aber noch nicht abgerechnet.
      draftId: sql<string | null>`(select d.id from ${documentLines} dl join ${documents} d on d.id = dl.document_id where dl.job_id = "jobs"."id" and d.status = 'draft' limit 1)`,
    })
    .from(jobs)
    .innerJoin(customers, eq(jobs.customerId, customers.id))
    .where(and(base, month ? and(gte(jobs.date, `${month}-01`), lt(jobs.date, `${shiftMonth(month, 1)}-01`)) : undefined))
    .orderBy(desc(jobs.date), desc(jobs.createdAt))
    .limit(OPEN_LIMIT);

  const groups = new Map<string, { name: string; sum: number; free: number; items: typeof rows }>();
  for (const r of rows) {
    const g = groups.get(r.job.customerId) ?? { name: r.customer, sum: 0, free: 0, items: [] };
    g.sum += jobValue(r.job.quantity, r.job.unitPriceNetCents);
    if (!r.draftId) g.free += 1;
    g.items.push(r);
    groups.set(r.job.customerId, g);
  }
  const total = [...groups.values()].reduce((s, g) => s + g.sum, 0);
  const tab = (key: string | undefined, label: string) => (
    <Link href={key ? `/einsaetze?status=${key}` : "/einsaetze"}
      className={status === key ? "chip-active" : "chip"}>{label}</Link>
  );

  return (
    <main className="mx-auto max-w-4xl p-6">
      <PageHeader title="Einsätze" action={<LinkButton href="/einsaetze/neu" primary>Einsatz erfassen</LinkButton>} />
      <div className="mt-4 flex flex-wrap gap-2">
        {tab(undefined, "Noch abzurechnen")}
        {tab("abgerechnet", "Abgerechnet")}
        {tab("alle", "Alle")}
      </div>
      {month && (
        <nav aria-label="Monat" className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          {prevMonth && <Link href={monthLink(prevMonth)} className="btn-secondary">← {monthName(prevMonth)}</Link>}
          <span className="px-2 font-medium">{monthName(month)}</span>
          {nextMonth && <Link href={monthLink(nextMonth)} className="btn-secondary">{monthName(nextMonth)} →</Link>}
        </nav>
      )}
      {filter === "done" && rows.length > 0 && (
        <p className="mt-4 text-sm text-neutral-600">Noch abzurechnen: <strong className="text-neutral-900">{formatEuro(total)}</strong>{organization.taxMode === "regel" && " netto"}</p>
      )}
      {month && rows.length > 0 && (
        <p className="mt-3 text-sm text-neutral-600">
          {plural(rows.length, "Einsatz", "Einsätze")} im {monthName(month)}: <strong className="text-neutral-900">{formatEuro(total)}</strong>{organization.taxMode === "regel" && " netto"}
        </p>
      )}
      {rows.length === OPEN_LIMIT && (
        <p className="mt-2 text-sm text-amber-700">Angezeigt werden die neuesten {OPEN_LIMIT.toLocaleString("de-DE")} Einsätze.</p>
      )}

      {rows.length === 0 ? (
        <EmptyState className="mt-8" title={filter === "done" ? "Alles abgerechnet." : month ? `Keine Einsätze im ${monthName(month)}.` : "Keine Einsätze."}>
          {filter === "done" ? "Neue Einsätze erfasst du hier oder direkt aus einem Termin." : null}
        </EmptyState>
      ) : (
        <div className="mt-4 space-y-4">
          {[...groups.entries()].map(([customerId, g]) => (
            <section key={customerId} className="card">
              {/* Handy: Name und Summe oben, darunter die Knöpfe; am PC alles in einer Zeile */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-neutral-200 px-4 py-2">
                <Link href={`/kunden/${customerId}`} className="mr-auto font-medium hover:underline">{g.name}</Link>
                <span className="text-sm tabular-nums">{formatEuro(g.sum)}</span>
                {filter === "done" && g.free > 0 && (
                  <span className="flex w-full items-center justify-end gap-3 sm:w-auto">
                    <Link href={`/einnahmen/neu?kunde=${customerId}`} className="text-sm link">Gutschrift erfassen</Link>
                    <form action={createDraft}>
                      <input type="hidden" name="customerId" value={customerId} />
                      <input type="hidden" name="withJobs" value="1" />
                      <SubmitButton variant="small">Rechnung erstellen</SubmitButton>
                    </form>
                  </span>
                )}
              </div>
              <ul className="divide-y divide-neutral-100">
                {g.items.map(({ job: j, draftId }) => (
                  <li key={j.id}>
                    <Link href={`/einsaetze/${j.id}`} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2 text-sm hover:bg-neutral-50 sm:flex-nowrap">
                      <span className="order-3 text-xs tabular-nums text-muted sm:order-1 sm:w-24 sm:shrink-0 sm:text-sm sm:text-neutral-600">{dateFmt.format(new Date(j.date))}</span>
                      <span className="order-1 min-w-0 flex-1 sm:order-2">
                        {j.description}
                        {(j.fromLocation || j.licensePlate) && (
                          <span className="block text-xs text-muted">
                            {[j.licensePlate, j.fromLocation && j.toLocation ? `${j.fromLocation} → ${j.toLocation}` : null].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </span>
                      <span aria-hidden="true" className="order-2 w-full sm:hidden" />
                      <span className="order-4 text-xs tabular-nums text-muted sm:order-3 sm:text-sm sm:text-neutral-600">{j.quantity.toLocaleString("de-DE")} {j.unit}</span>
                      <span className="order-1 tabular-nums sm:order-4 sm:w-24 sm:shrink-0 sm:text-right">{formatEuro(jobValue(j.quantity, j.unitPriceNetCents))}</span>
                      {j.status === "invoiced" && <span className="order-5 text-xs text-muted">{j.incomeId ? "per Gutschrift abgerechnet" : "abgerechnet"}</span>}
                      {j.status === "done" && draftId && <span className="order-5 text-xs text-amber-700">im Rechnungsentwurf</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
