import type { Metadata } from "next";
import { ConfirmButton } from "@/components/confirm-button";
import { todayLocal } from "@kos/core";
import { and, asc, eq } from "@kos/db";
import { expenses, files } from "@kos/db/schema";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EInvoiceView } from "@/components/einvoice-view";
import { BackLink, Panel } from "@/components/form";
import { db } from "@/lib/db";
import { readEInvoice } from "@/lib/einvoice";
import { expenseBilledOn, expenseJob, expenseJobOptions } from "@/lib/expense-jobs";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";
import { cancelExpense, updateExpense } from "../actions";
import { ExpenseForm } from "../expense-form";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Ausgabe" };

export default async function Ausgabe({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ importiert?: string }> }) {
  const { id } = await params;
  const { importiert } = await searchParams;
  if (!isUuid(id)) notFound();
  const { organization } = await requireOrganization();
  const [e] = await db.select().from(expenses).where(and(eq(expenses.id, id), eq(expenses.organizationId, organization.id)));
  if (!e) notFound();
  const [receipts, job, billed] = await Promise.all([
    db.select({ id: files.id, name: files.name, mimeType: files.mimeType, sizeBytes: files.sizeBytes })
      .from(files).where(and(eq(files.expenseId, id), eq(files.organizationId, organization.id))).orderBy(asc(files.createdAt)),
    e.jobId ? expenseJob(organization.id, e.jobId) : null,
    expenseBilledOn(organization.id, e.id),
  ]);
  // Ohne Einsatz: einen offenen Einsatz zuordnen können (z. B. Ticket erst aus dem Kontoauszug erfasst)
  const jobOptions = job || billed || e.cancelledAt ? [] : await expenseJobOptions(organization.id);
  const billedOn = billed && {
    href: `/rechnungen/${billed.id}`,
    label: billed.status === "draft" ? "steht im Rechnungsentwurf" : `auf Rechnung ${billed.number}`,
  };
  // E-Rechnungen (XML oder ZUGFeRD-PDF) lesbar anzeigen
  const einvoices = [];
  for (const f of receipts.filter((r) => r.mimeType.includes("xml") || r.mimeType === "application/pdf")) {
    const [row] = await db.select({ content: files.content }).from(files).where(eq(files.id, f.id));
    if (!row?.content) continue;
    const read = await readEInvoice(new Uint8Array(row.content), f.mimeType);
    if (read) einvoices.push({ id: f.id, name: f.name, read });
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <BackLink href="/ausgaben">Ausgaben</BackLink>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Ausgabe {e.cancelledAt ? "(storniert)" : "bearbeiten"}</h1>
        {!e.cancelledAt && billed?.status !== "draft" && (
          <ConfirmButton action={cancelExpense.bind(null, e.id)} label="Stornieren" question="Ausgabe stornieren? Sie wird per Gegenbuchung aus der EÜR genommen." confirmLabel="Ja, stornieren" />
        )}
      </div>
      {!e.cancelledAt && billed?.status === "draft" && (
        <Callout tone="neutral">
          Diese Ausgabe steht im <Link href={`/rechnungen/${billed.id}`} className="link">Rechnungsentwurf</Link>. Zum Stornieren nimm sie dort zuerst heraus.
        </Callout>
      )}
      {importiert && (
        <Callout tone="success">
          E-Rechnung übernommen. Bitte Kategorie prüfen und das Zahldatum eintragen, sobald du bezahlt hast. Erst dann zählt sie in der EÜR.
        </Callout>
      )}
      {einvoices.map((x) => (
        <Panel key={x.id} title={`E-Rechnung: ${x.name}`}>
          {"data" in x.read ? <EInvoiceView e={x.read.data} /> : <p className="text-sm text-red-700">{x.read.error}</p>}
        </Panel>
      ))}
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
      <fieldset disabled={Boolean(e.cancelledAt)}>
        <ExpenseForm action={updateExpense.bind(null, e.id)} taxMode={organization.taxMode} today={todayLocal()} submitLabel="Speichern" suppliers={[]} hasReceipt={receipts.length > 0}
          job={job} jobs={jobOptions} billedOn={billedOn || null}
          values={{
            supplier: e.supplier, supplierReference: e.supplierReference ?? "", description: e.description ?? "", date: e.date,
            gross: (e.grossCents / 100).toFixed(2).replace(".", ","), vatRate: String(e.vatRate), euerCategory: e.euerCategory, paidOn: e.paidOn ?? "",
            rebill: e.rebill ? "1" : "0",
          }} />
      </fieldset>
    </main>
  );
}
