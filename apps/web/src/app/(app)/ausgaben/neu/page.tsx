import type { Metadata } from "next";
import { categoryLabel, formatEuro, todayLocal } from "@kos/core";
import { and, eq, sql } from "@kos/db";
import { bankTransactions, files, inboxItems, jobs } from "@kos/db/schema";
import { expenseHistory, expenseTemplateFor } from "@/lib/bank-rules";
import { db } from "@/lib/db";
import { expenseJob, expenseJobOptions } from "@/lib/expense-jobs";
import { isUuid } from "@/lib/ids";
import { formatDate } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";
import { createExpense } from "../actions";
import { ExpenseForm, type KnownSupplier } from "../expense-form";
import { inboxValues } from "../inbox-values";
import { BackLink } from "@/components/form";

export const metadata: Metadata = { title: "Ausgabe erfassen" };

export default async function NeueAusgabe({ searchParams }: { searchParams: Promise<{ bank?: string; einsatz?: string; eingang?: string; foto?: string }> }) {
  const { bank, einsatz, eingang, foto } = await searchParams;
  const { organization } = await requireOrganization();
  const today = todayLocal();
  // Bisherige Händler mit der Kategorie ihrer letzten Ausgabe: für Vorschläge beim Tippen und die Kategorie.
  const known = await db.execute<KnownSupplier>(sql`
    select distinct on (lower(supplier)) supplier as name, euer_category as category
    from expenses where organization_id = ${organization.id} and cancelled_at is null
    order by lower(supplier), created_at desc
    limit 300`);
  // Aus dem Kontoauszug: Werte des Umsatzes vorbelegen und die Ausgabe damit verknüpfen.
  const [tx] = bank && isUuid(bank)
    ? await db.select().from(bankTransactions).where(and(eq(bankTransactions.id, bank), eq(bankTransactions.organizationId, organization.id)))
    : [];
  const fromBank = tx && tx.amountCents < 0 ? tx : null;
  // Aus dem Belegeingang: Anhänge der Mail werden zum Beleg, eine E-Rechnung belegt die Felder vor.
  const [inbox] = !fromBank && eingang && isUuid(eingang)
    ? await db.select().from(inboxItems).where(and(eq(inboxItems.id, eingang), eq(inboxItems.organizationId, organization.id), eq(inboxItems.status, "new")))
    : [];
  const inboxFiles = inbox
    ? await db.select({ id: files.id, name: files.name }).from(files).where(and(eq(files.inboxItemId, inbox.id), eq(files.organizationId, organization.id)))
    : [];
  // Wie die letzten Abbuchungen an dieselbe IBAN bzw. denselben Empfänger erfasst wurden
  const learned = fromBank ? expenseTemplateFor(fromBank, await expenseHistory(organization.id)) : null;
  // Aus einem Einsatz: Rückfahrt nach einer Überführung (Bahn, Bus) mit Strecke und Kennzeichen.
  const [job] = !fromBank && einsatz && isUuid(einsatz)
    ? await db.select().from(jobs).where(and(eq(jobs.id, einsatz), eq(jobs.organizationId, organization.id)))
    : [];
  const route = job ? [job.toLocation, job.fromLocation].filter(Boolean).join(" → ") : "";
  // Rückfahrt aus dem Einsatz: fest diesem Einsatz zugeordnet. Sonst lässt sich ein offener Einsatz auswählen.
  const [fixedJob, jobOptions] = await Promise.all([
    job ? expenseJob(organization.id, job.id) : null,
    job ? [] : expenseJobOptions(organization.id),
  ]);
  const values: Record<string, string> | undefined = fromBank ? {
    supplier: learned?.value.supplier ?? fromBank.counterparty ?? "", description: fromBank.purpose ?? "", date: fromBank.bookingDate, paidOn: fromBank.bookingDate,
    gross: (-fromBank.amountCents / 100).toFixed(2).replace(".", ","), vatRate: String(learned?.value.vatRate ?? 19), euerCategory: learned?.value.euerCategory ?? "", bankTransactionId: fromBank.id,
  } : inbox ? inboxValues(inbox, today) : job ? {
    date: job.date <= today ? job.date : today, paidOn: job.date <= today ? job.date : today, vatRate: "19", euerCategory: "reisekosten", returnTo: `/einsaetze/${job.id}`,
    description: [`Rückfahrt${route ? ` ${route}` : ""}`, job.licensePlate ? `nach Überführung ${job.licensePlate}` : "nach Überführung"].join(" "),
  } : undefined;
  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-6">
      <BackLink href={job ? `/einsaetze/${job.id}` : "/ausgaben"}>{job ? "Einsatz" : "Ausgaben"}</BackLink>
      <h1 className="mb-2 page-title">{job ? "Rückfahrt als Ausgabe erfassen" : "Ausgabe erfassen"}</h1>
      {fromBank && (
        <p className="mb-4 text-sm text-neutral-600">
          Aus dem Kontoauszug: {fromBank.counterparty ?? "Abbuchung"} am {formatDate(fromBank.bookingDate)} über {formatEuro(-fromBank.amountCents)}.{" "}
          {learned ? `Händler und Kategorie (${categoryLabel(learned.value.euerCategory)}) wie beim letzten Mal vorbelegt. Lade am besten den Beleg hoch.` : "Wähle noch die Kategorie und lade am besten den Beleg hoch."}
        </p>
      )}
      {inbox && (
        <div className="mb-4 space-y-1 text-sm text-neutral-600">
          <p>Aus dem Belegeingang: {inbox.subject || "Mail"}{inbox.fromName || inbox.fromAddress ? ` von ${inbox.fromName || inbox.fromAddress}` : ""}. {inbox.einvoice ? "Die Felder stammen aus der E-Rechnung." : "Die App liest den Anhang aus, prüf bitte Betrag und Kategorie."}</p>
          <p>Beleg: {inboxFiles.map((f, i) => <span key={f.id}>{i > 0 && ", "}<a href={`/belege/${f.id}`} target="_blank" rel="noreferrer" className="link">{f.name}</a></span>)}</p>
        </div>
      )}
      {job && (
        <p className="mb-4 text-sm text-neutral-600">
          Zum Einsatz vom {formatDate(job.date)}: {job.description}{job.licensePlate ? ` (${job.licensePlate})` : ""}. Trag den Preis des Tickets ein und fotografiere es am besten gleich.
          {fixedJob?.open && " Bezahlt der Kunde die Rückfahrt, kommt sie beim Abrechnen gleich mit auf die Rechnung."}
        </p>
      )}
      <ExpenseForm action={createExpense} taxMode={organization.taxMode} today={today} submitLabel="Ausgabe speichern" allowMore={!fromBank && !job && !inbox} quick={foto === "1" && !fromBank && !job && !inbox} hasReceipt={Boolean(inbox)}
        suppliers={[...known]} values={values} job={fixedJob} jobs={jobOptions}
        recognize={fromBank ? { locked: ["gross", "paidOn"] } : inbox ? (inbox.einvoice ? undefined : { inboxItemId: inbox.id }) : {}} />
    </main>
  );
}
