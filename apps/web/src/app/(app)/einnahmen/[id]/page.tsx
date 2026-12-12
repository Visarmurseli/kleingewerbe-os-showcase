import type { Metadata } from "next";
import { formatEuro, todayLocal } from "@kos/core";
import { and, asc, eq } from "@kos/db";
import { bankTransactions, files, incomes } from "@kos/db/schema";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/confirm-button";
import { BackLink, Panel } from "@/components/form";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { INCOME_KINDS } from "@/lib/income-labels";
import { customerChoices, incomeJobOptions } from "@/lib/incomes";
import { formatDate } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";
import { plural } from "@/lib/text";
import { cancelIncome, updateIncome } from "../actions";
import { IncomeForm } from "../income-form";
import { Flash } from "@/components/flash";

export const metadata: Metadata = { title: "Einnahme" };

export default async function Einnahme({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ gespeichert?: string; storniert?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const { organization } = await requireOrganization();
  const [row] = await db.select({ i: incomes, bank: { id: bankTransactions.id, bookingDate: bankTransactions.bookingDate } }).from(incomes)
    .leftJoin(bankTransactions, eq(bankTransactions.id, incomes.bankTransactionId))
    .where(and(eq(incomes.id, id), eq(incomes.organizationId, organization.id)));
  if (!row) notFound();
  const { i } = row;
  const [receipts, customerList, jobOptions] = await Promise.all([
    db.select({ id: files.id, name: files.name, mimeType: files.mimeType, sizeBytes: files.sizeBytes })
      .from(files).where(and(eq(files.incomeId, id), eq(files.organizationId, organization.id))).orderBy(asc(files.createdAt)),
    customerChoices(organization.id),
    incomeJobOptions(organization.id, organization.taxMode, i.id),
  ]);
  const linked = jobOptions.filter((j) => j.linked);
  const cancelled = Boolean(i.cancelledAt);

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <BackLink href="/einnahmen">Einnahmen</BackLink>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{INCOME_KINDS[i.kind].label}</p>
          <h1 className="page-title">{i.payer} {cancelled && <span className="text-muted">(storniert)</span>}</h1>
        </div>
        {!cancelled && (
          <ConfirmButton action={cancelIncome.bind(null, i.id)} label="Stornieren" confirmLabel="Ja, stornieren"
            question={linked.length
              ? `Einnahme stornieren? Sie wird per Gegenbuchung aus der EÜR genommen, und ${linked.length === 1 ? "ihr Einsatz ist" : `ihre ${linked.length} Einsätze sind`} wieder abzurechnen.`
              : "Einnahme stornieren? Sie wird per Gegenbuchung aus der EÜR genommen."} />
        )}
      </div>
      {sp.gespeichert && !cancelled && (
        <Flash param="gespeichert">Gespeichert.</Flash>
      )}
      {sp.storniert !== undefined && cancelled && (
        <Flash param="storniert">
          Storniert.{Number(sp.storniert) > 0 && ` ${plural(Number(sp.storniert), "Einsatz steht", "Einsätze stehen")} wieder unter „Noch abzurechnen“.`}
        </Flash>
      )}
      <p className="text-sm text-neutral-600">
        {formatEuro(i.grossCents)}
        {i.receivedOn ? ` · eingegangen am ${formatDate(i.receivedOn)}` : " · noch nicht eingegangen"}
        {row.bank?.id && <> · <Link href="/buchhaltung/bank?tab=zugeordnet" className="link">mit Kontoumsatz verknüpft</Link></>}
      </p>
      {receipts.length > 0 && (
        <Panel title="Belege">
          <ul className="space-y-2 text-sm">
            {receipts.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3">
                <a href={`/belege/${f.id}`} target="_blank" className="link">{f.name}</a>
                <span className="text-muted">{Math.ceil(f.sizeBytes / 1024)} KB</span>
                {f.mimeType.startsWith("image/") && !f.mimeType.includes("hei") && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/belege/${f.id}`} alt={f.name} className="mt-2 block max-h-64 rounded border border-neutral-200" />
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <fieldset disabled={cancelled}>
        <IncomeForm action={updateIncome.bind(null, i.id)} taxMode={organization.taxMode} today={todayLocal()} customers={customerList}
          jobs={cancelled ? [] : jobOptions} submitLabel="Speichern" hasReceipt={receipts.length > 0}
          values={{
            kind: i.kind, payer: i.payer, customerId: i.customerId ?? "", date: i.date, receivedOn: i.receivedOn ?? "", reference: i.reference ?? "",
            description: i.description ?? "", gross: (i.grossCents / 100).toFixed(2).replace(".", ","), vatRate: String(i.vatRate),
            jobIds: linked.map((j) => j.id).join(","),
          }} />
      </fieldset>
    </main>
  );
}
