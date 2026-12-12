import { and, desc, eq, sql } from "@kos/db";
import { customers, documentLines, documents, expenses, jobs } from "@kos/db/schema";
import { db } from "./db";
import { formatDate } from "./invoices";

/** Einsatz, dem eine Ausgabe zugeordnet werden kann (z. B. die Rückfahrt nach einer Überführung). */
export type ExpenseJob = {
  id: string;
  label: string;
  customer: string;
  /** Noch nicht abgerechnet: Die Ausgabe kann mit dem Einsatz auf die Rechnung. */
  open: boolean;
  /** Vorschlag fürs Weiterberechnen (siehe rebillByCustomer) */
  rebill: boolean;
};

type JobRow = Pick<typeof jobs.$inferSelect, "id" | "date" | "description" | "licensePlate" | "status" | "customerId">;

/**
 * Vorschlag je Kunde: weiterberechnen, wenn bei seinen letzten zehn Ausgaben zu Einsätzen mindestens eine weiterberechnet
 * wurde oder es noch keine gibt. Wer Rückfahrten bezahlt, bekommt sie also wieder auf die Rechnung, auch wenn zwischendurch
 * ein Parkticket nicht weiterberechnet wurde. Hat ein Kunde zuletzt nie etwas bezahlt, ist das Häkchen aus.
 */
async function rebillByCustomer(organizationId: string, customerIds: string[]) {
  if (customerIds.length === 0) return new Map<string, boolean>();
  const rows = await db.execute<{ customer_id: string; rebill: boolean }>(sql`
    select customer_id, bool_or(rebill) as rebill from (
      select j.customer_id, e.rebill, row_number() over (partition by j.customer_id order by e.created_at desc) as n
      from ${expenses} e join ${jobs} j on j.id = e.job_id
      where e.organization_id = ${organizationId} and e.cancelled_at is null
        and j.customer_id in (${sql.join(customerIds.map((c) => sql`${c}`), sql`, `)})
    ) recent
    where n <= 10
    group by customer_id`);
  return new Map([...rows].map((r) => [r.customer_id, r.rebill]));
}

const toOption = (j: JobRow, customer: string, rebill: Map<string, boolean>): ExpenseJob => ({
  id: j.id,
  label: [formatDate(j.date), j.description, j.licensePlate].filter(Boolean).join(" · "),
  customer,
  open: j.status === "done",
  rebill: rebill.get(j.customerId) ?? true,
});

/** Ein bestimmter Einsatz als Auswahl für das Ausgabenformular. */
export async function expenseJob(organizationId: string, jobId: string): Promise<ExpenseJob | null> {
  const [row] = await db.select({ job: jobs, customer: customers.name }).from(jobs)
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(and(eq(jobs.id, jobId), eq(jobs.organizationId, organizationId)));
  if (!row) return null;
  return toOption(row.job, row.customer, await rebillByCustomer(organizationId, [row.job.customerId]));
}

/** Die letzten noch nicht abgerechneten Einsätze, denen man eine Ausgabe zuordnen kann. */
export async function expenseJobOptions(organizationId: string): Promise<ExpenseJob[]> {
  const rows = await db.select({ job: jobs, customer: customers.name }).from(jobs)
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(and(eq(jobs.organizationId, organizationId), eq(jobs.status, "done")))
    .orderBy(desc(jobs.date), desc(jobs.createdAt))
    .limit(100);
  const rebill = await rebillByCustomer(organizationId, [...new Set(rows.map((r) => r.job.customerId))]);
  return rows.map((r) => toOption(r.job, r.customer, rebill));
}

/** Rechnung oder Entwurf, auf dem eine Ausgabe weiterberechnet wird (stornierte Rechnungen zählen nicht). */
export async function expenseBilledOn(organizationId: string, expenseId: string) {
  const [row] = await db.select({ id: documents.id, number: documents.number, status: documents.status })
    .from(documentLines).innerJoin(documents, eq(documents.id, documentLines.documentId))
    .where(and(eq(documentLines.expenseId, expenseId), eq(documents.organizationId, organizationId), sql`${documents.status} <> 'cancelled'`))
    .limit(1);
  return row ?? null;
}
