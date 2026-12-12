import { EXPENSE_CATEGORIES, type LearnedFrom, learnFromHistory, splitGross } from "@kos/core";
import { and, desc, eq, sql } from "@kos/db";
import { bankTransactions, expenses } from "@kos/db/schema";
import { audit } from "./audit";
import { type BankTx, unlinkedBankTx } from "./bank";
import { db } from "./db";
import { bookExpense } from "./ledger";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Wie eine Abbuchung zuletzt als Ausgabe erfasst wurde. */
export type ExpenseTemplate = { supplier: string; euerCategory: string; vatRate: number };
export type ExpenseHistory = LearnedFrom<ExpenseTemplate>[];

const sameExpense = (a: ExpenseTemplate, b: ExpenseTemplate) =>
  a.supplier.trim().toLowerCase() === b.supplier.trim().toLowerCase() && a.euerCategory === b.euerCategory && a.vatRate === b.vatRate;

/** Ausgaben, die mit einem Kontoumsatz verknüpft sind, neueste zuerst: daraus lernt "wie letztes Mal". */
export async function expenseHistory(organizationId: string, q: Tx | typeof db = db): Promise<ExpenseHistory> {
  const rows = await q.select({
    supplier: expenses.supplier, euerCategory: expenses.euerCategory, vatRate: expenses.vatRate,
    iban: bankTransactions.counterpartyIban, counterparty: bankTransactions.counterparty,
  })
    .from(expenses)
    .innerJoin(bankTransactions, eq(bankTransactions.id, expenses.bankTransactionId))
    .where(and(eq(expenses.organizationId, organizationId), sql`${expenses.cancelledAt} is null`))
    .orderBy(desc(bankTransactions.bookingDate), desc(expenses.createdAt))
    .limit(2000);
  return rows
    .filter((r) => r.euerCategory in EXPENSE_CATEGORIES)
    .map((r) => ({ iban: r.iban, counterparty: r.counterparty, value: { supplier: r.supplier, euerCategory: r.euerCategory, vatRate: r.vatRate } }));
}

/** Vorlage für eine Abbuchung, wenn die letzten Zuordnungen eindeutig sind. */
export function expenseTemplateFor(t: Pick<BankTx, "amountCents" | "counterpartyIban" | "counterparty">, history: ExpenseHistory) {
  if (t.amountCents >= 0) return null;
  return learnFromHistory(t, history, sameExpense);
}

/** Erfasst eine Abbuchung wie zuletzt als bezahlte Ausgabe (ohne Beleg) und verknüpft sie. */
export async function createExpenseLikeLastTime(tx: Tx, a: { organizationId: string; userId: string; taxMode: "kleinunternehmer" | "regel"; bankTransactionId: string }): Promise<string | null> {
  const [t] = await tx.select().from(bankTransactions)
    .where(and(eq(bankTransactions.id, a.bankTransactionId), eq(bankTransactions.organizationId, a.organizationId),
      unlinkedBankTx(sql`"bank_transactions"."id"`)))
    .for("update");
  if (!t || t.ignoredAt) return "Dieser Umsatz ist schon zugeordnet oder ausgeblendet.";
  const learned = expenseTemplateFor(t, await expenseHistory(a.organizationId, tx));
  if (!learned) return "Für diesen Umsatz gibt es keine eindeutige frühere Ausgabe.";
  const { supplier, euerCategory } = learned.value;
  const gross = -t.amountCents;
  const vatRate = a.taxMode === "kleinunternehmer" ? 0 : learned.value.vatRate;
  const { net, vat } = splitGross(gross, vatRate, a.taxMode);
  const [e] = await tx.insert(expenses).values({
    organizationId: a.organizationId, date: t.bookingDate, supplier, description: t.purpose?.slice(0, 500) || null,
    grossCents: gross, vatRate, netCents: net, vatCents: vat, euerCategory, paidOn: t.bookingDate, bankTransactionId: t.id,
  }).returning();
  await bookExpense(tx, e!);
  await audit(tx, { organizationId: a.organizationId, userId: a.userId, action: "create", entity: "expense", entityId: e!.id, after: { ...e, source: `wie letztes Mal (${learned.by === "iban" ? "IBAN" : "Name"})` } });
  return null;
}
