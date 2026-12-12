import { jobValue } from "@kos/core";
import { and, asc, desc, eq, inArray, sql } from "@kos/db";
import { customers, documentLines, documents, incomes, jobs } from "@kos/db/schema";
import { rebilledExpenseCents } from "./cockpit";
import { db } from "./db";
import { INCOME_KINDS } from "./income-labels";
import { formatDate } from "./invoices";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Einsatz, der mit einer Gutschrift abgerechnet werden kann oder schon mit ihr abgerechnet ist. */
export type IncomeJob = {
  id: string;
  customerId: string;
  label: string;
  /** Wert wie beim Abrechnen: Einsatz plus weiterberechnete Ausgaben (Kleinunternehmer brutto, sonst netto) */
  valueCents: number;
  /** Schon mit dieser Einnahme abgerechnet */
  linked: boolean;
};

/** Steht der Einsatz in einem Rechnungsentwurf? Dann kann er nicht gleichzeitig per Gutschrift abgerechnet werden. */
const inDraft = sql`exists (select 1 from ${documentLines} dl join ${documents} d on d.id = dl.document_id where dl.job_id = "jobs"."id" and d.status = 'draft')`;

/**
 * Einsätze für das Einnahmenformular: alle erledigten, noch nicht abgerechneten (auch nicht im Rechnungsentwurf)
 * und die schon mit dieser Einnahme abgerechneten.
 */
export async function incomeJobOptions(organizationId: string, taxMode: "kleinunternehmer" | "regel", incomeId?: string): Promise<IncomeJob[]> {
  const rows = await db.select({ job: jobs, expenseCents: rebilledExpenseCents(taxMode) }).from(jobs)
    .where(and(
      eq(jobs.organizationId, organizationId),
      incomeId
        ? sql`((${jobs.status} = 'done' and ${jobs.incomeId} is null and not ${inDraft}) or ${jobs.incomeId} = ${incomeId})`
        : sql`${jobs.status} = 'done' and ${jobs.incomeId} is null and not ${inDraft}`,
    ))
    .orderBy(asc(jobs.date), asc(jobs.createdAt))
    .limit(1000);
  return rows.map(({ job: j, expenseCents }) => ({
    id: j.id,
    customerId: j.customerId,
    label: [formatDate(j.date), j.description, j.licensePlate].filter(Boolean).join(" · "),
    valueCents: jobValue(j.quantity, j.unitPriceNetCents) + expenseCents,
    linked: Boolean(incomeId) && j.incomeId === incomeId,
  }));
}

/**
 * Setzt die Einsätze, die mit einer Einnahme abgerechnet sind. Neue werden "abgerechnet", abgewählte wieder "erledigt".
 * Nur erledigte Einsätze des Kunden der Einnahme, die in keiner Rechnung und keinem Entwurf stehen. Gibt einen Fehler oder null zurück.
 */
export async function setIncomeJobs(tx: Tx, organizationId: string, incomeId: string, customerId: string | null, wanted: string[]): Promise<string | null> {
  const current = await tx.select({ id: jobs.id, customerId: jobs.customerId }).from(jobs)
    .where(and(eq(jobs.organizationId, organizationId), eq(jobs.incomeId, incomeId))).for("update");
  const want = new Set(customerId ? wanted : []);
  // Abgewählt oder von einem anderen Kunden (der Zahler wurde geändert): wieder frei.
  const remove = current.filter((j) => j.customerId !== customerId || !want.has(j.id)).map((j) => j.id);
  const keep = new Set(current.map((j) => j.id).filter((id) => !remove.includes(id)));
  const add = [...want].filter((id) => !keep.has(id));
  if (remove.length) {
    await tx.update(jobs).set({ status: "done", incomeId: null, updatedAt: new Date() })
      .where(and(eq(jobs.organizationId, organizationId), eq(jobs.incomeId, incomeId), inArray(jobs.id, remove)));
  }
  if (add.length) {
    const ok = await tx.select({ id: jobs.id }).from(jobs).where(and(
      eq(jobs.organizationId, organizationId), eq(jobs.customerId, customerId!), inArray(jobs.id, add),
      eq(jobs.status, "done"), sql`${jobs.incomeId} is null`, sql`not ${inDraft}`,
    )).for("update");
    if (ok.length !== add.length) return "Ein gewählter Einsatz ist inzwischen anders abgerechnet oder steht in einem Rechnungsentwurf. Bitte die Auswahl prüfen.";
    await tx.update(jobs).set({ status: "invoiced", incomeId, updatedAt: new Date() }).where(inArray(jobs.id, add));
  }
  return null;
}

/** Wie ein abgerechneter Einsatz abgerechnet wurde: Rechnung oder Gutschrift. Für den Hinweis auf der Einsatzseite. */
export async function jobBilling(organizationId: string, job: { id: string; incomeId: string | null }) {
  if (job.incomeId) {
    const [i] = await db.select({ id: incomes.id, kind: incomes.kind, reference: incomes.reference, date: incomes.date, payer: incomes.payer })
      .from(incomes).where(and(eq(incomes.id, job.incomeId), eq(incomes.organizationId, organizationId)));
    if (i) {
      const what = i.kind === "self_billing" ? `Gutschrift${i.reference ? ` ${i.reference}` : ""}` : INCOME_KINDS[i.kind].label;
      return { href: `/einnahmen/${i.id}`, label: `${what} vom ${formatDate(i.date)}` };
    }
  }
  const [d] = await db.select({ id: documents.id, number: documents.number }).from(documentLines)
    .innerJoin(documents, eq(documents.id, documentLines.documentId))
    .where(and(eq(documentLines.jobId, job.id), eq(documents.organizationId, organizationId), eq(documents.kind, "invoice"),
      sql`${documents.status} not in ('draft', 'cancelled')`))
    .orderBy(desc(documents.createdAt)).limit(1);
  return d ? { href: `/rechnungen/${d.id}`, label: `Rechnung ${d.number}` } : null;
}

/** Einnahmen ohne Rechnung eines Kunden, neueste zuerst (für die Kundenakte). */
export async function customerIncomes(organizationId: string, customerId: string) {
  return db.select().from(incomes)
    .where(and(eq(incomes.organizationId, organizationId), eq(incomes.customerId, customerId)))
    .orderBy(desc(incomes.date), desc(incomes.createdAt))
    .limit(30);
}

/** Kunden für die Auswahl „Von“: nicht archiviert, nach Name. */
export async function customerChoices(organizationId: string) {
  return db.select({ id: customers.id, name: customers.name }).from(customers)
    .where(and(eq(customers.organizationId, organizationId), sql`${customers.archivedAt} is null`))
    .orderBy(asc(customers.name))
    .limit(2000);
}
