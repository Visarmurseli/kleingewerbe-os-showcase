import type { Metadata } from "next";
import { formatEuro, todayLocal } from "@kos/core";
import { and, eq } from "@kos/db";
import { bankTransactions, customers } from "@kos/db/schema";
import { BackLink } from "@/components/form";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { looksLikeSelfBilling } from "@/lib/income-labels";
import { customerChoices, incomeJobOptions } from "@/lib/incomes";
import { formatDate } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";
import { createIncome } from "../actions";
import { IncomeForm } from "../income-form";

export const metadata: Metadata = { title: "Einnahme erfassen" };

const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export default async function NeueEinnahme({ searchParams }: { searchParams: Promise<{ bank?: string; kunde?: string }> }) {
  const { bank, kunde } = await searchParams;
  const { organization } = await requireOrganization();
  const today = todayLocal();
  const [customerList, jobOptions, [tx], [customer]] = await Promise.all([
    customerChoices(organization.id),
    incomeJobOptions(organization.id, organization.taxMode),
    // Aus dem Kontoauszug: Werte des Zahlungseingangs vorbelegen und die Einnahme damit verknüpfen.
    bank && isUuid(bank)
      ? db.select().from(bankTransactions).where(and(eq(bankTransactions.id, bank), eq(bankTransactions.organizationId, organization.id)))
      : [],
    // Von den Einsätzen eines Kunden aus: seine offenen Einsätze gleich auswählen
    kunde && isUuid(kunde)
      ? db.select({ id: customers.id, name: customers.name }).from(customers).where(and(eq(customers.id, kunde), eq(customers.organizationId, organization.id)))
      : [],
  ]);
  const fromBank = tx && tx.amountCents > 0 ? tx : null;

  const values: Record<string, string> = fromBank ? {
    kind: looksLikeSelfBilling(fromBank.purpose) ? "self_billing" : "no_invoice",
    payer: fromBank.counterparty ?? "", description: fromBank.purpose ?? "", date: fromBank.bookingDate, receivedOn: fromBank.bookingDate,
    gross: euros(fromBank.amountCents), bankTransactionId: fromBank.id,
  } : customer ? {
    kind: "self_billing", payer: customer.name, customerId: customer.id, date: today,
    jobIds: jobOptions.filter((j) => j.customerId === customer.id).map((j) => j.id).join(","),
  } : { kind: "self_billing", date: today };

  return (
    <main className="mx-auto max-w-3xl p-6">
      <BackLink href={fromBank ? "/buchhaltung/bank" : customer ? "/einsaetze" : "/einnahmen"}>{fromBank ? "Kontoauszug" : customer ? "Einsätze" : "Einnahmen"}</BackLink>
      <h1 className="mb-2 page-title">Einnahme erfassen</h1>
      <p className="mb-4 text-sm text-neutral-600">
        {fromBank
          ? `Aus dem Kontoauszug: ${fromBank.counterparty ?? "Eingang"} am ${formatDate(fromBank.bookingDate)} über ${formatEuro(fromBank.amountCents)}. Wähle die Art und lade am besten die Gutschrift oder den Beleg hoch.`
          : "Für Geld, für das du keine eigene Rechnung schreibst. Erst mit dem Zahlungseingang zählt es in der EÜR und bei der Kleinunternehmergrenze."}
      </p>
      <IncomeForm action={createIncome} values={values} taxMode={organization.taxMode} today={today} customers={customerList} jobs={jobOptions}
        submitLabel="Einnahme speichern" />
    </main>
  );
}
