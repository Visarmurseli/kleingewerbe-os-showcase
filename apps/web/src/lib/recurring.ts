import { dueRuns, nextRunAfter, recurringPeriod, todayLocal } from "@kos/core";
import { and, eq, lte, ne, sql } from "@kos/db";
import { documentLines, documents, type organizations, recurringInvoices } from "@kos/db/schema";
import { audit } from "./audit";
import { db } from "./db";
import { recalc } from "./invoices";

type Organization = typeof organizations.$inferSelect;
export type RecurringInvoice = typeof recurringInvoices.$inferSelect;
export type RecurringLine = RecurringInvoice["lines"][number];

/**
 * Legt für jedes fällige Abo die Rechnungsentwürfe an (auch nachgeholte, wenn die App länger nicht offen war) und
 * rückt den nächsten Stichtag weiter. Läuft beim Öffnen der Übersicht und der Rechnungen, einen Zeitplaner gibt es nicht.
 * Gibt die Zahl der neuen Entwürfe zurück.
 */
export async function createDueRecurringDrafts(organization: Organization, userId: string, today = todayLocal()): Promise<number> {
  const due = await db.select({ id: recurringInvoices.id }).from(recurringInvoices)
    .where(and(eq(recurringInvoices.organizationId, organization.id), eq(recurringInvoices.active, true), lte(recurringInvoices.nextDate, today)))
    .limit(1);
  if (due.length === 0) return 0;

  return db.transaction(async (tx) => {
    // Zwei Seiten gleichzeitig geöffnet: nur eine legt an
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`abo:${organization.id}`}))`);
    const schedules = await tx.select().from(recurringInvoices)
      .where(and(eq(recurringInvoices.organizationId, organization.id), eq(recurringInvoices.active, true), lte(recurringInvoices.nextDate, today)))
      .for("update");
    let created = 0;
    for (const r of schedules) {
      const runs = dueRuns(r.startDate, r.intervalMonths, r.nextDate, today, r.endDate);
      for (const run of runs) {
        const period = recurringPeriod(r.startDate, r.intervalMonths, run, r.inAdvance);
        // Stichtag zurückgestellt: denselben Zeitraum nicht zweimal abrechnen
        const [exists] = await tx.select({ id: documents.id }).from(documents)
          .where(and(eq(documents.recurringId, r.id), eq(documents.serviceFrom, period.from), eq(documents.serviceTo, period.to), ne(documents.status, "cancelled")))
          .limit(1);
        if (exists) continue;
        const [doc] = await tx.insert(documents).values({
          organizationId: organization.id,
          customerId: r.customerId,
          kind: "invoice",
          status: "draft",
          taxMode: organization.taxMode,
          serviceFrom: period.from,
          serviceTo: period.to,
          note: r.note,
          recurringId: r.id,
        }).returning();
        if (!doc) throw new Error("Entwurf konnte nicht angelegt werden");
        if (r.lines.length) {
          await tx.insert(documentLines).values(r.lines.map((l, i) => ({
            organizationId: organization.id,
            documentId: doc.id,
            position: i + 1,
            serviceId: l.serviceId ?? null,
            description: l.description,
            quantity: l.quantity,
            unit: l.unit,
            unitPriceNetCents: l.unitPriceNetCents,
            vatRate: organization.taxMode === "kleinunternehmer" ? 0 : l.vatRate,
            lineNetCents: 0,
          })));
          await recalc(tx, doc.id, organization.taxMode);
        }
        await audit(tx, { organizationId: organization.id, userId, action: "create", entity: "document", entityId: doc.id, after: { ...doc, fromRecurring: r.id, run } });
        created += 1;
      }
      // Nächster Stichtag nach dem letzten angelegten. Mehr als 12 verpasste Stichtage: der Rest wird übersprungen.
      let next = nextRunAfter(r.startDate, r.intervalMonths, runs.at(-1) ?? r.nextDate);
      while (next <= today) next = nextRunAfter(r.startDate, r.intervalMonths, next);
      const finished = r.endDate != null && next > r.endDate;
      await tx.update(recurringInvoices).set({
        nextDate: next,
        active: !finished,
        updatedAt: new Date(),
      }).where(eq(recurringInvoices.id, r.id));
    }
    return created;
  });
}

/** Positionen eines Belegs als Vorlage für ein Abo (ohne Einsätze und Auslagen, die gehören zu genau einer Rechnung) */
export function linesForRecurring(lines: { description: string; quantity: number; unit: string; unitPriceNetCents: number; vatRate: number; serviceId: string | null }[]): RecurringLine[] {
  return lines.map((l) => ({
    description: l.description, quantity: l.quantity, unit: l.unit, unitPriceNetCents: l.unitPriceNetCents, vatRate: l.vatRate, serviceId: l.serviceId,
  }));
}

/** Nettosumme der Abo-Positionen (für die Liste; die genaue Summe rechnet der Entwurf) */
export const recurringSum = (lines: { quantity: number; unitPriceNetCents: number }[]) =>
  lines.reduce((s, l) => s + Math.round(l.quantity * l.unitPriceNetCents), 0);
