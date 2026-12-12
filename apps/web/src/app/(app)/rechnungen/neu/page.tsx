import type { Metadata } from "next";
import { formatEuro, jobValue } from "@kos/core";
import { and, asc, eq, sql } from "@kos/db";
import { customers, documentLines, documents, jobs } from "@kos/db/schema";
import { BackLink, Panel, Select } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { rebilledExpenseCents } from "@/lib/cockpit";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";
import { createDraft } from "../actions";

export const metadata: Metadata = { title: "Neue Rechnung" };

export default async function NeueRechnung({ searchParams }: { searchParams: Promise<{ kunde?: string }> }) {
  const { kunde } = await searchParams;
  const { organization } = await requireOrganization();

  const open = await db
    .select({ job: jobs, customer: customers.name, expenseCents: rebilledExpenseCents(organization.taxMode) })
    .from(jobs)
    .innerJoin(customers, eq(jobs.customerId, customers.id))
    .where(and(
      eq(jobs.organizationId, organization.id),
      eq(jobs.status, "done"),
      sql`not exists (select 1 from ${documentLines} dl join ${documents} d on d.id = dl.document_id where dl.job_id = ${jobs.id} and d.status = 'draft')`,
    ))
    .orderBy(asc(customers.name), asc(jobs.date));
  const groups = new Map<string, { name: string; count: number; sum: number }>();
  for (const r of open) {
    const g = groups.get(r.job.customerId) ?? { name: r.customer, count: 0, sum: 0 };
    g.count += 1;
    g.sum += jobValue(r.job.quantity, r.job.unitPriceNetCents) + r.expenseCents;
    groups.set(r.job.customerId, g);
  }
  const all = await db.select({ id: customers.id, name: customers.name, number: customers.customerNumber }).from(customers)
    .where(and(eq(customers.organizationId, organization.id), sql`${customers.archivedAt} is null`)).orderBy(asc(customers.name));

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <BackLink href="/rechnungen">Rechnungen</BackLink>
      <h1 className="page-title">Neue Rechnung</h1>

      <Panel title="Aus erledigten Einsätzen">
        {groups.size === 0 ? (
          <p className="text-sm text-neutral-600">Keine offenen Einsätze. Erfasse zuerst einen Einsatz oder erstelle unten eine leere Rechnung.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {[...groups.entries()].map(([id, g]) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span>
                  <span className="font-medium">{g.name}</span>
                  <span className="ml-2 text-muted">{g.count} {g.count === 1 ? "Einsatz" : "Einsätze"} · {formatEuro(g.sum)}</span>
                </span>
                <form action={createDraft}>
                  <input type="hidden" name="customerId" value={id} />
                  <input type="hidden" name="withJobs" value="1" />
                  <SubmitButton variant={kunde === id ? "primary" : "secondary"}>Rechnung erstellen</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Leere Rechnung">
        {all.length === 0 ? (
          <p className="text-sm text-neutral-600">Lege zuerst einen Kunden an.</p>
        ) : (
          <form action={createDraft} className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <Select label="Kunde" name="customerId" defaultValue={kunde ?? ""} required>
                <option value="" disabled>Kunde wählen</option>
                {all.map((c) => <option key={c.id} value={c.id}>{c.name}{c.number ? ` (${c.number})` : ""}</option>)}
              </Select>
            </div>
            <SubmitButton variant="primary">Entwurf anlegen</SubmitButton>
          </form>
        )}
      </Panel>
    </main>
  );
}
