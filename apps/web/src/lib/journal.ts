import { NOT_REVENUE_CATEGORIES } from "@kos/core";
import { and, asc, eq, gte, lt, sql } from "@kos/db";
import { customers, documents, expenses, incomes, ledgerEntries, payments } from "@kos/db/schema";
import { db } from "@/lib/db";

/** Journalzeilen eines Jahres mit Herkunft (Rechnung, Ausgabe oder Einnahme ohne Rechnung). */
export async function loadJournal(organizationId: string, year: number) {
  return db
    .select({
      id: ledgerEntries.id,
      date: ledgerEntries.date,
      direction: ledgerEntries.direction,
      netCents: ledgerEntries.netCents,
      vatCents: ledgerEntries.vatCents,
      vatRate: ledgerEntries.vatRate,
      euerCategory: ledgerEntries.euerCategory,
      reversal: sql<boolean>`${ledgerEntries.reversesEntryId} is not null`,
      invoiceNumber: documents.number,
      invoiceCustomer: customers.name,
      expenseId: expenses.id,
      supplier: expenses.supplier,
      supplierReference: expenses.supplierReference,
      description: expenses.description,
      incomeId: incomes.id,
      payer: incomes.payer,
      incomeReference: incomes.reference,
      incomeDescription: incomes.description,
    })
    .from(ledgerEntries)
    .leftJoin(payments, eq(ledgerEntries.paymentId, payments.id))
    .leftJoin(documents, eq(payments.documentId, documents.id))
    .leftJoin(customers, eq(documents.customerId, customers.id))
    .leftJoin(expenses, eq(ledgerEntries.expenseId, expenses.id))
    .leftJoin(incomes, eq(ledgerEntries.incomeId, incomes.id))
    .where(and(
      eq(ledgerEntries.organizationId, organizationId),
      gte(ledgerEntries.date, `${year}-01-01`),
      lt(ledgerEntries.date, `${year + 1}-01-01`),
    ))
    .orderBy(asc(ledgerEntries.date), asc(ledgerEntries.createdAt));
}

/** Umsatz eines Jahres (für die Kleinunternehmergrenze): Nettoeinnahmen ohne die, die nicht zum Umsatz zählen. */
export async function revenueOfYear(organizationId: string, year: number) {
  const [r] = await db
    .select({ sum: sql<number>`coalesce(sum(${ledgerEntries.netCents}), 0)::int` })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.organizationId, organizationId),
      eq(ledgerEntries.direction, "income"),
      sql`${ledgerEntries.euerCategory} not in (${sql.join(NOT_REVENUE_CATEGORIES.map((c) => sql`${c}`), sql`, `)})`,
      gte(ledgerEntries.date, `${year}-01-01`),
      lt(ledgerEntries.date, `${year + 1}-01-01`),
    ));
  return r?.sum ?? 0;
}
