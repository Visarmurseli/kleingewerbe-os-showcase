import { formatEuro, RECURRING_INTERVALS, type RecurringInterval } from "@kos/core";
import { asc, eq } from "@kos/db";
import { customers, recurringInvoices } from "@kos/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/invoices";
import { createDueRecurringDrafts, recurringSum } from "@/lib/recurring";
import { requireOrganization } from "@/lib/session";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Abo-Rechnungen" };

export default async function Abos() {
  const { user, organization } = await requireOrganization();
  await createDueRecurringDrafts(organization, user.id);
  const rows = await db.select({ r: recurringInvoices, customer: customers.name }).from(recurringInvoices)
    .innerJoin(customers, eq(recurringInvoices.customerId, customers.id))
    .where(eq(recurringInvoices.organizationId, organization.id))
    .orderBy(asc(recurringInvoices.active), asc(recurringInvoices.nextDate));
  rows.sort((a, b) => Number(b.r.active) - Number(a.r.active));
  const ku = organization.taxMode === "kleinunternehmer";

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <PageHeader title="Abo-Rechnungen">
        Für Kunden, die jeden Monat (oder jedes Quartal, jedes Jahr) dasselbe bekommen. Am Stichtag legt die App einen Rechnungsentwurf mit dem passenden
        Leistungszeitraum an; du prüfst ihn und schickst ihn ab. Ein Abo legst du bei einer Rechnung unten über „Regelmäßig wiederholen“ an.
      </PageHeader>
      {rows.length === 0 ? (
        <EmptyState title="Noch keine Abos.">
          Öffne eine <Link href="/rechnungen?status=alle" className="link">Rechnung</Link> und tippe unten auf „Regelmäßig wiederholen“.
        </EmptyState>
      ) : (
        <ul className="card divide-y divide-neutral-100 overflow-hidden">
          {rows.map(({ r, customer }) => (
            <li key={r.id}>
              <Link href={`/rechnungen/abos/${r.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-neutral-50">
                <span className="min-w-0">
                  <span className="block font-medium">{r.title}</span>
                  <span className="block text-sm text-neutral-600">
                    {customer} · {RECURRING_INTERVALS[r.intervalMonths as RecurringInterval] ?? `alle ${r.intervalMonths} Monate`}
                    {r.active ? ` · nächste am ${formatDate(r.nextDate)}` : r.endDate && r.nextDate > r.endDate ? " · beendet" : " · pausiert"}
                  </span>
                </span>
                <span className={`tabular-nums ${r.active ? "" : "text-muted"}`}>{formatEuro(recurringSum(r.lines))}{!ku && " netto"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
