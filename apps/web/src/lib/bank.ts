import type { MatchCandidate } from "@kos/core";
import { and, desc, eq, inArray, type SQL, sql } from "@kos/db";
import { bankTransactions, customers, documents, expenses, incomes, payments } from "@kos/db/schema";
import { db } from "./db";
import { audit } from "./audit";
import { bookExpense, bookIncome, recordPayment } from "./ledger";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type BankTx = typeof bankTransactions.$inferSelect;

/**
 * Bedingung für Umsätze, die mit nichts verknüpft sind (keine Zahlung, Ausgabe oder Einnahme).
 * `id` ist die Spalte mit der Umsatz-ID, z. B. sql`"bank_transactions"."id"`.
 */
export const unlinkedBankTx = (id: SQL) => sql`not exists (select 1 from ${payments} p where p.bank_transaction_id = ${id})
  and not exists (select 1 from ${expenses} e where e.bank_transaction_id = ${id})
  and not exists (select 1 from ${incomes} i where i.bank_transaction_id = ${id})`;

/** Umsätze mit Angabe, womit sie verknüpft sind. */
export async function loadBankTransactions(organizationId: string) {
  const rows = await db.select({
    tx: bankTransactions,
    payment: { id: payments.id, documentId: payments.documentId, number: documents.number },
    expense: { id: expenses.id, supplier: expenses.supplier },
    income: { id: incomes.id, payer: incomes.payer, kind: incomes.kind, reference: incomes.reference },
  })
    .from(bankTransactions)
    .leftJoin(payments, eq(payments.bankTransactionId, bankTransactions.id))
    .leftJoin(documents, eq(documents.id, payments.documentId))
    .leftJoin(expenses, eq(expenses.bankTransactionId, bankTransactions.id))
    .leftJoin(incomes, eq(incomes.bankTransactionId, bankTransactions.id))
    .where(eq(bankTransactions.organizationId, organizationId))
    .orderBy(desc(bankTransactions.bookingDate), desc(bankTransactions.createdAt));
  // Gemischte Teilobjekte aus Left Joins kommen als Objekte voller null zurück.
  return rows.map((r) => ({
    tx: r.tx,
    payment: r.payment?.id ? r.payment : null,
    expense: r.expense?.id ? r.expense : null,
    income: r.income?.id ? r.income : null,
  }));
}

/** Alles, was ein Umsatz treffen kann: offene Rechnungen, unverknüpfte Zahlungen, Ausgaben und Einnahmen ohne Rechnung. */
export async function loadCandidates(organizationId: string): Promise<MatchCandidate[]> {
  const [invoices, pays, exps, incs] = await Promise.all([
    db.select({
      id: documents.id, number: documents.number, gross: documents.grossCents, name: customers.name,
      paid: sql<number>`coalesce((select sum(p.amount_cents) from ${payments} p where p.document_id = "documents"."id"), 0)::int`,
    }).from(documents).innerJoin(customers, eq(customers.id, documents.customerId))
      .where(and(eq(documents.organizationId, organizationId), eq(documents.kind, "invoice"), inArray(documents.status, ["finalized", "sent"]))),
    db.select({ id: payments.id, amount: payments.amountCents, paidOn: payments.paidOn, number: documents.number, name: customers.name })
      .from(payments).innerJoin(documents, eq(documents.id, payments.documentId)).innerJoin(customers, eq(customers.id, documents.customerId))
      .where(and(eq(payments.organizationId, organizationId), sql`${payments.bankTransactionId} is null`)),
    db.select().from(expenses).where(and(eq(expenses.organizationId, organizationId), sql`${expenses.cancelledAt} is null`, sql`${expenses.bankTransactionId} is null`)),
    db.select().from(incomes).where(and(eq(incomes.organizationId, organizationId), sql`${incomes.cancelledAt} is null`, sql`${incomes.bankTransactionId} is null`)),
  ]);
  return [
    ...invoices.filter((i) => i.gross - i.paid > 0).map((i): MatchCandidate => ({ kind: "invoice", id: i.id, amountCents: i.gross - i.paid, reference: i.number, name: i.name })),
    ...pays.map((p): MatchCandidate => ({ kind: "payment", id: p.id, amountCents: p.amount, reference: p.number, name: p.name, date: p.paidOn })),
    ...exps.map((e): MatchCandidate => ({ kind: "expense", id: e.id, amountCents: e.grossCents, reference: e.supplierReference, name: e.supplier, date: e.paidOn })),
    ...incs.map((i): MatchCandidate => ({ kind: "income", id: i.id, amountCents: i.grossCents, reference: i.reference, name: i.payer, date: i.receivedOn })),
  ];
}

/** Verknüpft einen Umsatz mit Rechnung, vorhandener Zahlung, Ausgabe oder Einnahme ohne Rechnung. */
export async function applyMatch(tx: Tx, a: { organizationId: string; userId: string; bankTransactionId: string; kind: MatchCandidate["kind"]; targetId: string }): Promise<string | null> {
  const [t] = await tx.select().from(bankTransactions)
    .where(and(eq(bankTransactions.id, a.bankTransactionId), eq(bankTransactions.organizationId, a.organizationId))).for("update");
  if (!t) return "Umsatz nicht gefunden.";
  if (t.ignoredAt) return "Dieser Umsatz ist ausgeblendet.";
  const [linkedPay] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.bankTransactionId, t.id));
  const [linkedExp] = await tx.select({ id: expenses.id }).from(expenses).where(eq(expenses.bankTransactionId, t.id));
  const [linkedInc] = await tx.select({ id: incomes.id }).from(incomes).where(eq(incomes.bankTransactionId, t.id));
  if (linkedPay || linkedExp || linkedInc) return "Dieser Umsatz ist schon zugeordnet.";

  if (a.kind === "invoice") {
    if (t.amountCents <= 0) return "Nur Zahlungseingänge können einer Rechnung zugeordnet werden.";
    return recordPayment(tx, {
      organizationId: a.organizationId, userId: a.userId, documentId: a.targetId, paidOn: t.bookingDate, amountCents: t.amountCents,
      note: "Kontoauszug", bankTransactionId: t.id,
    });
  }
  if (a.kind === "payment") {
    const [p] = await tx.select().from(payments)
      .where(and(eq(payments.id, a.targetId), eq(payments.organizationId, a.organizationId))).for("update");
    if (!p || p.bankTransactionId) return "Zahlung nicht gefunden oder schon verknüpft.";
    if (p.amountCents !== t.amountCents) return "Der Betrag der Zahlung passt nicht zum Umsatz.";
    await tx.update(payments).set({ bankTransactionId: t.id, updatedAt: new Date() }).where(eq(payments.id, p.id));
    await audit(tx, { organizationId: a.organizationId, userId: a.userId, action: "link", entity: "payment", entityId: p.id, after: { bankTransactionId: t.id } });
    return null;
  }
  if (a.kind === "income") {
    const [i] = await tx.select().from(incomes)
      .where(and(eq(incomes.id, a.targetId), eq(incomes.organizationId, a.organizationId))).for("update");
    if (!i || i.cancelledAt || i.bankTransactionId) return "Einnahme nicht gefunden oder schon verknüpft.";
    if (t.amountCents <= 0 || i.grossCents !== t.amountCents) return "Der Betrag der Einnahme passt nicht zum Umsatz.";
    const [after] = await tx.update(incomes).set({ bankTransactionId: t.id, receivedOn: i.receivedOn ?? t.bookingDate, updatedAt: new Date() })
      .where(eq(incomes.id, i.id)).returning();
    if (!i.receivedOn) await bookIncome(tx, after!); // vorher offen: jetzt als eingegangen buchen
    await audit(tx, { organizationId: a.organizationId, userId: a.userId, action: "link", entity: "income", entityId: i.id, before: i, after });
    return null;
  }
  const [e] = await tx.select().from(expenses)
    .where(and(eq(expenses.id, a.targetId), eq(expenses.organizationId, a.organizationId))).for("update");
  if (!e || e.cancelledAt || e.bankTransactionId) return "Ausgabe nicht gefunden oder schon verknüpft.";
  if (t.amountCents >= 0 || e.grossCents !== -t.amountCents) return "Der Betrag der Ausgabe passt nicht zum Umsatz.";
  const [after] = await tx.update(expenses).set({ bankTransactionId: t.id, paidOn: e.paidOn ?? t.bookingDate, updatedAt: new Date() })
    .where(eq(expenses.id, e.id)).returning();
  if (!e.paidOn) await bookExpense(tx, after!); // vorher offen: jetzt als bezahlt buchen
  await audit(tx, { organizationId: a.organizationId, userId: a.userId, action: "link", entity: "expense", entityId: e.id, before: e, after });
  return null;
}
