import type { Metadata } from "next";
import { mayDelete, RECORD_CATEGORIES, type RecordCategory, todayLocal } from "@kos/core";
import { and, asc, eq, sql } from "@kos/db";
import { customers, files, records } from "@kos/db/schema";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink, Panel } from "@/components/form";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { formatDate } from "@/lib/invoices";
import { retentionText } from "@/lib/records";
import { requireOrganization } from "@/lib/session";
import { ActionButton } from "../../rechnungen/invoice-controls";
import { addFiles, deleteRecord, updateRecord } from "../actions";
import { AddFilesForm } from "../files-form";
import { RecordForm } from "../record-form";

export const metadata: Metadata = { title: "Unterlage" };

const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default async function Unterlage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { organization } = await requireOrganization();
  const today = todayLocal();
  const [r] = await db.select().from(records)
    .where(and(eq(records.id, id), eq(records.organizationId, organization.id), sql`${records.deletedAt} is null`));
  if (!r) notFound();
  const [fileRows, customerRows] = await Promise.all([
    db.select({ id: files.id, name: files.name, mimeType: files.mimeType, sizeBytes: files.sizeBytes, createdAt: files.createdAt })
      .from(files).where(and(eq(files.recordId, id), eq(files.organizationId, organization.id))).orderBy(asc(files.createdAt)),
    db.select({ id: customers.id, name: customers.name }).from(customers)
      .where(and(eq(customers.organizationId, organization.id), sql`(${customers.archivedAt} is null or ${customers.id} = ${r.customerId ?? null})`)).orderBy(asc(customers.name)),
  ]);
  const customer = customerRows.find((c) => c.id === r.customerId);
  const ret = retentionText(r, today);
  const canDelete = mayDelete(r, today);
  const values = {
    title: r.title, category: r.category, customerId: r.customerId ?? "", documentDate: r.documentDate, note: r.note ?? "",
    retention: r.keepForever ? "forever" : r.retainUntil ? "date" : "none", retainUntil: r.retainUntil ?? "",
  };

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <BackLink href="/unterlagen">Unterlagen</BackLink>
      <div>
        <h1 className="page-title">{r.title}</h1>
        <p className="text-sm text-neutral-600">
          {RECORD_CATEGORIES[r.category as RecordCategory]?.label ?? r.category} · {formatDate(r.documentDate)}
          {customer && <> · <Link href={`/kunden/${customer.id}`} className="link">{customer.name}</Link></>}
        </p>
        <p className={`text-sm ${ret.tone}`}>{ret.text}</p>
      </div>

      <Panel title="Dateien">
        <ul className="mb-4 divide-y divide-neutral-100 text-sm">
          {fileRows.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <a href={`/belege/${f.id}`} target="_blank" rel="noreferrer" className="link min-w-0 break-all">{f.name}</a>
              <span className="text-muted">{size(f.sizeBytes)}</span>
            </li>
          ))}
        </ul>
        <AddFilesForm action={addFiles.bind(null, id)} />
      </Panel>

      <Panel title="Angaben">
        <RecordForm action={updateRecord.bind(null, id)} customers={customerRows} today={today} submitLabel="Speichern" values={values} />
      </Panel>

      <Panel title="Löschen">
        {canDelete ? (
          <>
            <p className="mb-3 text-sm text-neutral-600">Löscht die Unterlage mit allen Dateien endgültig. In älteren Sicherungen bleibt sie erhalten.</p>
            <ActionButton action={deleteRecord.bind(null, id)} label="Unterlage endgültig löschen" confirm={{ question: "Unterlage mit allen Dateien endgültig löschen?", confirmLabel: "Ja, endgültig löschen" }} />
          </>
        ) : (
          <p className="text-sm text-neutral-600">
            {r.keepForever
              ? "Diese Unterlage ist als dauerhaft markiert. Wenn du sie wirklich löschen willst, stelle die Aufbewahrung oben zuerst auf „Keine Frist“."
              : `Löschen geht erst nach Ablauf der Aufbewahrungsfrist am ${formatDate(r.retainUntil)}.`}
          </p>
        )}
      </Panel>
    </main>
  );
}
