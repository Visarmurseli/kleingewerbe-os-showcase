import type { Metadata } from "next";
import { formatEuro, todayLocal } from "@kos/core";
import { and, desc, eq, inArray, sql } from "@kos/db";
import { customers, documentLines, documents, jobs, payments } from "@kos/db/schema";
import { DataTable, FilterChips, parseSort, sortParam, type Sort } from "@/components/data-table";
import { LinkButton } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { listHref, PAGE_SIZE, Pager, pageNumber } from "@/components/pager";
import { docMorph, Morph } from "@/components/motion";
import { EmptyState, StatusPill } from "@/components/states";
import { db } from "@/lib/db";
import { DOC_STATUS_LABEL, formatDate } from "@/lib/invoices";
import { createDueRecurringDrafts } from "@/lib/recurring";
import { requireOrganization } from "@/lib/session";
import { plural } from "@/lib/text";

export const metadata: Metadata = { title: "Rechnungen" };

const TABS = {
  offen: { label: "Offen", status: ["finalized", "sent"] as const },
  entwuerfe: { label: "Entwürfe", status: ["draft"] as const },
  bezahlt: { label: "Bezahlt", status: ["paid"] as const },
  alle: { label: "Alle", status: null },
};

const SORT = {
  nummer: documents.number,
  kunde: sql`lower(${customers.name})`,
  datum: sql`coalesce(${documents.issueDate}, ${documents.createdAt}::date)`,
  faellig: documents.dueDate,
  betrag: documents.grossCents,
};
const DEFAULT_SORT: Sort = { key: "datum", desc: true };

export default async function Rechnungen({ searchParams }: { searchParams: Promise<{ status?: string; seite?: string; sort?: string }> }) {
  const sp = await searchParams;
  const key = (sp.status && sp.status in TABS ? sp.status : "offen") as keyof typeof TABS;
  const tab = TABS[key];
  const sort = parseSort(sp.sort, Object.keys(SORT), DEFAULT_SORT);
  const { user, organization } = await requireOrganization();
  const today = todayLocal();
  await createDueRecurringDrafts(organization, user.id, today);

  const paidSum = sql<number>`coalesce((select sum(p.amount_cents) from ${payments} p where p.document_id = "documents"."id"), 0)::int`;
  const base = and(eq(documents.organizationId, organization.id), inArray(documents.kind, ["invoice", "cancellation"]));
  // Stornorechnungen sind nie "offen"; sie erscheinen unter "Alle".
  const isOpen = sql`${documents.kind} = 'invoice' and ${documents.status} in ('finalized', 'sent')`;
  const where = key === "offen" ? and(base, isOpen) : and(base, tab.status ? inArray(documents.status, [...tab.status]) : undefined);
  // Zähler an den Reitern und offene Summen über alle Rechnungen, nicht nur über die angezeigte Seite
  const [agg] = await db
    .select({
      offen: sql<number>`(count(*) filter (where ${isOpen}))::int`,
      entwuerfe: sql<number>`(count(*) filter (where ${documents.status} = 'draft'))::int`,
      bezahlt: sql<number>`(count(*) filter (where ${documents.status} = 'paid'))::int`,
      alle: sql<number>`count(*)::int`,
      open: sql<number>`(coalesce(sum(${documents.grossCents} - ${paidSum}) filter (where ${isOpen}), 0))::int`,
      overdue: sql<number>`(coalesce(sum(${documents.grossCents} - ${paidSum}) filter (where ${isOpen} and ${documents.dueDate} < ${today}), 0))::int`,
    })
    .from(documents)
    .innerJoin(customers, eq(documents.customerId, customers.id))
    .where(base);
  const total = agg?.[key] ?? 0;
  const page = pageNumber(sp.seite, total);
  const by = SORT[sort.key as keyof typeof SORT];
  const rows = await db
    .select({ doc: documents, customer: customers.name, paid: paidSum })
    .from(documents)
    .innerJoin(customers, eq(documents.customerId, customers.id))
    .where(where)
    .orderBy(sort.desc ? sql`${by} desc nulls last` : sql`${by} asc nulls last`, desc(documents.number), desc(documents.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  // Leer bei „Offen“: Gibt es Einsätze, die noch auf eine Rechnung warten?
  const [unbilled] = key === "offen" && total === 0
    ? await db.select({ n: sql<number>`count(*)::int` }).from(jobs).where(and(
      eq(jobs.organizationId, organization.id),
      eq(jobs.status, "done"),
      sql`not exists (select 1 from ${documentLines} dl join ${documents} d on d.id = dl.document_id where dl.job_id = ${jobs.id} and d.status = 'draft')`,
    ))
    : [];

  const sortValue = sortParam(sort, DEFAULT_SORT);
  const href = (p: { status?: string; sort?: string | null; seite?: number }) =>
    listHref("/rechnungen", { status: p.status === "offen" ? null : p.status, sort: p.sort, seite: p.seite });
  const pager = (className: string) => (
    <Pager page={page} total={total} noun="Rechnungen" sorted={sortValue !== null} className={className}
      href={(n) => href({ status: key, sort: sortValue, seite: n })} />
  );
  type Row = (typeof rows)[number];
  const overdue = ({ doc: d }: Row) => (d.status === "finalized" || d.status === "sent") && d.dueDate != null && d.dueDate < today;
  const status = (r: Row) => overdue(r)
    ? <StatusPill tone="danger">Überfällig</StatusPill>
    : r.doc.kind !== "cancellation" && <StatusPill tone={r.doc.status === "paid" ? "success" : "neutral"}>{DOC_STATUS_LABEL[r.doc.status]}</StatusPill>;
  const partly = (r: Row) => r.paid > 0 && r.doc.status !== "paid" ? `${formatEuro(r.paid)} bezahlt` : null;

  return (
    <main className="mx-auto max-w-6xl p-6">
      <PageHeader title="Rechnungen" action={<LinkButton href="/rechnungen/neu" primary>Neue Rechnung</LinkButton>} />
      <FilterChips className="mt-4" label="Rechnungen filtern" items={Object.entries(TABS).map(([k, t]) => ({
        href: href({ status: k, sort: sortValue }),
        label: t.label,
        count: k === "alle" ? undefined : agg?.[k as keyof typeof TABS],
        active: key === k,
      }))} />
      {key === "offen" && total > 0 && (
        <p className="mt-4 text-sm text-neutral-600">
          Offen <strong className="font-semibold text-fg tabular-nums">{formatEuro(agg!.open)}</strong>
          {agg!.overdue > 0 && <>, davon überfällig <strong className="font-semibold text-red-700 tabular-nums">{formatEuro(agg!.overdue)}</strong></>}
        </p>
      )}
      {pager("mt-4")}

      {rows.length === 0 ? (
        key === "offen" && (unbilled?.n ?? 0) > 0 ? (
          <EmptyState className="mt-8" title="Keine offenen Rechnungen."
            action={<LinkButton href="/einsaetze" primary>Abrechnen</LinkButton>}>
            Abzurechnen {unbilled!.n === 1 ? "ist" : "sind"} gerade {plural(unbilled!.n, "Einsatz", "Einsätze")}.
          </EmptyState>
        ) : (
          <EmptyState className="mt-8"
            title={key === "offen" ? "Keine offenen Rechnungen." : key === "entwuerfe" ? "Keine Entwürfe." : key === "bezahlt" ? "Noch keine bezahlten Rechnungen." : "Noch keine Rechnungen."}
            action={<LinkButton href="/rechnungen/neu">Rechnung erstellen</LinkButton>} />
        )
      ) : (
        <DataTable
          className="mt-4"
          label="Rechnungen"
          rows={rows}
          rowKey={(r) => r.doc.id}
          href={(r) => `/rechnungen/${r.doc.id}`}
          sort={sort}
          sortHref={(s) => href({ status: key, sort: sortParam(s, DEFAULT_SORT) })}
          columns={[
            {
              key: "nummer", label: "Nummer", first: "desc", className: "whitespace-nowrap",
              cell: (r) => (
                <span className="font-medium tabular-nums">
                  <Morph name={docMorph(r.doc).nr} at="lg">{r.doc.number ?? "Entwurf"}</Morph>
                  {r.doc.kind === "cancellation" && <span className="block text-xs font-normal text-muted">Stornorechnung</span>}
                </span>
              ),
            },
            { key: "kunde", label: "Kunde", first: "asc", className: "w-full", cell: (r) => r.customer },
            { key: "datum", label: "Datum", first: "desc", className: "whitespace-nowrap tabular-nums", cell: (r) => formatDate(r.doc.issueDate) || "–" },
            {
              key: "faellig", label: "Fällig", first: "asc", className: "whitespace-nowrap tabular-nums",
              cell: (r) => <span className={overdue(r) ? "text-red-700" : ""}>{r.doc.dueDate ? formatDate(r.doc.dueDate) : "–"}</span>,
            },
            {
              key: "status", label: "Status", className: "whitespace-nowrap",
              cell: (r) => <>{status(r)}{partly(r) && <span className="mt-0.5 block text-xs text-muted">{partly(r)}</span>}</>,
            },
            { key: "betrag", label: "Betrag", first: "desc", numeric: true, className: "whitespace-nowrap", cell: (r) => <Morph name={docMorph(r.doc).betrag} at="lg">{formatEuro(r.doc.grossCents)}</Morph> },
          ]}
          mobile={(r) => ({
            title: r.customer,
            amount: <Morph name={docMorph(r.doc).betrag} at="mobile">{formatEuro(r.doc.grossCents)}</Morph>,
            meta: (
              <>
                {status(r)}
                <span className="tabular-nums"><Morph name={docMorph(r.doc).nr} at="mobile">{r.doc.number ?? "Entwurf"}</Morph></span>
                {r.doc.kind === "cancellation" && <span>Stornorechnung</span>}
                {(overdue(r) || r.doc.issueDate) && <span className="tabular-nums">{overdue(r) ? `fällig seit ${formatDate(r.doc.dueDate)}` : formatDate(r.doc.issueDate)}</span>}
                {partly(r) && <span>{partly(r)}</span>}
              </>
            ),
          })}
        />
      )}
      {pager("mt-4")}
    </main>
  );
}
