import { and, eq, sql } from "@kos/db";
import { documents, expenses, incomes, ledgerEntries, payments } from "@kos/db/schema";
import { audit } from "./audit";
import type { db } from "./db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Expense = typeof expenses.$inferSelect;
type Income = typeof incomes.$inferSelect;

/** Bucht eine bezahlte Ausgabe ins Journal (Abflussprinzip: am Zahltag). */
export async function bookExpense(tx: Tx, e: Expense) {
  if (!e.paidOn || e.cancelledAt) return;
  await tx.insert(ledgerEntries).values({
    organizationId: e.organizationId, date: e.paidOn, direction: "expense", netCents: e.netCents, vatCents: e.vatCents,
    vatRate: e.vatCents === 0 ? 0 : e.vatRate, euerCategory: e.euerCategory, expenseId: e.id,
  });
}

/**
 * Hebt alle noch wirksamen Buchungen einer Ausgabe oder Einnahme per Gegenbuchung auf.
 * Journalzeilen werden nie geändert oder gelöscht (GoBD). Die Gegenbuchung trägt das Datum der
 * ursprünglichen Buchung, damit die EÜR des betroffenen Jahres stimmt; der Zeitpunkt steht in created_at.
 */
async function reverseEntries(tx: Tx, organizationId: string, link: { expenseId: string } | { incomeId: string }) {
  const open = await tx.select().from(ledgerEntries).where(and(
    eq(ledgerEntries.organizationId, organizationId),
    "expenseId" in link ? eq(ledgerEntries.expenseId, link.expenseId) : eq(ledgerEntries.incomeId, link.incomeId),
    sql`${ledgerEntries.reversesEntryId} is null`,
    sql`not exists (select 1 from ${ledgerEntries} r where r.reverses_entry_id = ${ledgerEntries.id})`,
  ));
  for (const e of open) {
    await tx.insert(ledgerEntries).values({
      organizationId, date: e.date, direction: e.direction, netCents: -e.netCents, vatCents: -e.vatCents,
      vatRate: e.vatRate, euerCategory: e.euerCategory, ...link, reversesEntryId: e.id,
    });
  }
}

export const reverseExpense = (tx: Tx, organizationId: string, expenseId: string) => reverseEntries(tx, organizationId, { expenseId });

/** Bucht eine eingegangene Einnahme ohne eigene Rechnung ins Journal (Zuflussprinzip: am Tag des Eingangs). */
export async function bookIncome(tx: Tx, i: Income) {
  if (!i.receivedOn || i.cancelledAt) return;
  await tx.insert(ledgerEntries).values({
    organizationId: i.organizationId, date: i.receivedOn, direction: "income", netCents: i.netCents, vatCents: i.vatCents,
    vatRate: i.vatCents === 0 ? 0 : i.vatRate, euerCategory: i.euerCategory, incomeId: i.id,
  });
}

export const reverseIncome = (tx: Tx, organizationId: string, incomeId: string) => reverseEntries(tx, organizationId, { incomeId });

/**
 * Erfasst eine Zahlung auf eine Rechnung, bucht sie als Betriebseinnahme (Zuflussprinzip) und
 * setzt die Rechnung auf bezahlt, sobald nichts mehr offen ist. Gibt eine Fehlermeldung oder null zurück.
 */
export async function recordPayment(tx: Tx, p: {
  organizationId: string; userId: string; documentId: string; paidOn: string; amountCents: number; note: string | null; bankTransactionId?: string | null;
}): Promise<string | null> {
  const [doc] = await tx.select().from(documents)
    .where(and(eq(documents.id, p.documentId), eq(documents.organizationId, p.organizationId))).for("update");
  if (!doc || doc.kind !== "invoice") return "Rechnung nicht gefunden";
  if (doc.status !== "finalized" && doc.status !== "sent") return "Für diese Rechnung kann keine Zahlung erfasst werden.";
  if (p.amountCents <= 0) return "Der Betrag muss größer als 0 sein.";
  const prev = await tx.select({ amount: payments.amountCents }).from(payments).where(eq(payments.documentId, p.documentId));
  const paidBefore = prev.reduce((s, x) => s + x.amount, 0);
  if (paidBefore + p.amountCents > doc.grossCents) return "Der Betrag ist höher als der offene Rest der Rechnung.";

  const [pay] = await tx.insert(payments).values({
    organizationId: p.organizationId, documentId: p.documentId, paidOn: p.paidOn, amountCents: p.amountCents, note: p.note,
    bankTransactionId: p.bankTransactionId ?? null,
  }).returning();
  const vat = doc.grossCents > 0 ? Math.round((p.amountCents * doc.vatCents) / doc.grossCents) : 0;
  await tx.insert(ledgerEntries).values({
    organizationId: p.organizationId, date: p.paidOn, direction: "income", netCents: p.amountCents - vat, vatCents: vat,
    vatRate: doc.vatCents === 0 ? 0 : Math.round((doc.vatCents * 100) / Math.max(doc.netCents, 1)),
    euerCategory: "betriebseinnahmen", paymentId: pay!.id,
  });
  if (paidBefore + p.amountCents === doc.grossCents) {
    await tx.update(documents).set({ status: "paid", updatedAt: new Date() }).where(eq(documents.id, p.documentId));
  }
  await audit(tx, { organizationId: p.organizationId, userId: p.userId, action: "create", entity: "payment", entityId: pay?.id, after: pay });
  return null;
}
