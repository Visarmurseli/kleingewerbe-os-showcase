import type { Metadata } from "next";
import { formatEuro, todayLocal } from "@kos/core";
import { and, desc, eq, inArray, sql } from "@kos/db";
import { customers, documents } from "@kos/db/schema";
import { DataTable, FilterChips, parseSort, sortParam, type Sort } from "@/components/data-table";
import { LinkButton } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { listHref, PAGE_SIZE, Pager, pageNumber } from "@/components/pager";
import { docMorph, Morph } from "@/components/motion";
import { EmptyState, StatusPill } from "@/components/states";
import { db } from "@/lib/db";
import { formatDate, QUOTE_STATUS_LABEL } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";

export const metadata: Metadata = { title: "Angebote" };

const TABS = {
  offen: { label: "Offen", status: ["finalized", "sent"] as const },
  entwuerfe: { label: "Entwürfe", status: ["draft"] as const },
  angenommen: { label: "Angenommen", status: ["accepted"] as const },
  abgelehnt: { label: "Abgelehnt", status: ["declined"] as const },
  alle: { label: "Alle", status: null },
};

const SORT = {
  nummer: documents.number,
  kunde: sql`lower(${customers.name})`,
  datum: sql`coalesce(${documents.issueDate}, ${documents.createdAt}::date)`,
  gueltig: documents.dueDate,
  betrag: documents.grossCents,
};
const DEFAULT_SORT: Sort = { key: "datum", desc: true };

export default async function Angebote({ searchParams }: { searchParams: Promise<{ status?: string; seite?: string; sort?: string }> }) {
  const sp = await searchParams;
  const key = (sp.status && sp.status in TABS ? sp.status : "offen") as keyof typeof TABS;
  const tab = TABS[key];
  const sort = parseSort(sp.sort, Object.keys(SORT), DEFAULT_SORT);
  const { organization } = await requireOrganization();
  const today = todayLocal();
  const base = and(eq(documents.organizationId, organization.id), eq(documents.kind, "quote"));
  const where = and(base, tab.status ? inArray(documents.status, [...tab.status]) : undefined);
  const isOpen = sql`${documents.status} in ('finalized', 'sent')`;
  const [agg] = await db
    .select({
      offen: sql<number>`(count(*) filter (where ${isOpen}))::int`,
      entwuerfe: sql<number>`(count(*) filter (where ${documents.status} = 'draft'))::int`,
      angenommen: sql<number>`(count(*) filter (where ${documents.status} = 'accepted'))::int`,
      abgelehnt: sql<number>`(count(*) filter (where ${documents.status} = 'declined'))::int`,
      alle: sql<number>`count(*)::int`,
      open: sql<number>`(coalesce(sum(${documents.grossCents}) filter (where ${isOpen}), 0))::int`,
      expired: sql<number>`(coalesce(sum(${documents.grossCents}) filter (where ${isOpen} and ${documents.dueDate} < ${today}), 0))::int`,
    })
    .from(documents)
    .innerJoin(customers, eq(documents.customerId, customers.id))
    .where(base);
  const total = agg?.[key] ?? 0;
  const page = pageNumber(sp.seite, total);
  const by = SORT[sort.key as keyof typeof SORT];
  const rows = await db
    .select({ doc: documents, customer: customers.name })
    .from(documents)
    .innerJoin(customers, eq(documents.customerId, customers.id))
    .where(where)
    .orderBy(sort.desc ? sql`${by} desc nulls last` : sql`${by} asc nulls last`, desc(documents.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const sortValue = sortParam(sort, DEFAULT_SORT);
  const href = (p: { status?: string; sort?: string | null; seite?: number }) =>
    listHref("/angebote", { status: p.status === "offen" ? null : p.status, sort: p.sort, seite: p.seite });
  const pager = (className: string) => (
    <Pager page={page} total={total} noun="Angebote" sorted={sortValue !== null} className={className}
      href={(n) => href({ status: key, sort: sortValue, seite: n })} />
  );
  type Row = (typeof rows)[number];
  const expired = ({ doc: d }: Row) => (d.status === "finalized" || d.status === "sent") && d.dueDate != null && d.dueDate < today;
  const status = (r: Row) => expired(r)
    ? <StatusPill tone="warning">Abgelaufen</StatusPill>
    : <StatusPill tone={r.doc.status === "accepted" ? "success" : "neutral"}>{QUOTE_STATUS_LABEL[r.doc.status]}</StatusPill>;

  return (
    <main className="mx-auto max-w-6xl p-6">
      <PageHeader title="Angebote" action={<LinkButton href="/angebote/neu" primary>Neues Angebot</LinkButton>} />
      <FilterChips className="mt-4" label="Angebote filtern" items={Object.entries(TABS).map(([k, t]) => ({
        href: href({ status: k, sort: sortValue }),
        label: t.label,
        count: k === "alle" ? undefined : agg?.[k as keyof typeof TABS],
        active: key === k,
      }))} />
      {key === "offen" && total > 0 && (
        <p className="mt-4 text-sm text-neutral-600">
          Angeboten <strong className="font-semibold text-fg tabular-nums">{formatEuro(agg!.open)}</strong>
          {agg!.expired > 0 && <>, davon abgelaufen <strong className="font-semibold text-amber-800 tabular-nums">{formatEuro(agg!.expired)}</strong></>}
        </p>
      )}
      {pager("mt-4")}
      {rows.length === 0 ? (
        <EmptyState className="mt-8"
          title={key === "offen" ? "Keine offenen Angebote." : key === "alle" ? "Noch keine Angebote." : `Keine Angebote unter „${tab.label}“.`}
          action={<LinkButton href="/angebote/neu">Angebot erstellen</LinkButton>} />
      ) : (
        <DataTable
          className="mt-4"
          label="Angebote"
          rows={rows}
          rowKey={(r) => r.doc.id}
          href={(r) => `/angebote/${r.doc.id}`}
          sort={sort}
          sortHref={(s) => href({ status: key, sort: sortParam(s, DEFAULT_SORT) })}
          columns={[
            { key: "nummer", label: "Nummer", first: "desc", className: "whitespace-nowrap", cell: (r) => <span className="font-medium tabular-nums"><Morph name={docMorph(r.doc).nr} at="lg">{r.doc.number ?? "Entwurf"}</Morph></span> },
            { key: "kunde", label: "Kunde", first: "asc", className: "w-full", cell: (r) => r.customer },
            { key: "datum", label: "Datum", first: "desc", className: "whitespace-nowrap tabular-nums", cell: (r) => formatDate(r.doc.issueDate) || "–" },
            {
              key: "gueltig", label: "Gültig bis", first: "asc", className: "whitespace-nowrap tabular-nums",
              cell: (r) => <span className={expired(r) ? "text-amber-800" : ""}>{formatDate(r.doc.dueDate) || "–"}</span>,
            },
            { key: "status", label: "Status", className: "whitespace-nowrap", cell: status },
            { key: "betrag", label: "Betrag", first: "desc", numeric: true, className: "whitespace-nowrap", cell: (r) => <Morph name={docMorph(r.doc).betrag} at="lg">{formatEuro(r.doc.grossCents)}</Morph> },
          ]}
          mobile={(r) => ({
            title: r.customer,
            amount: <Morph name={docMorph(r.doc).betrag} at="mobile">{formatEuro(r.doc.grossCents)}</Morph>,
            meta: (
              <>
                {status(r)}
                <span className="tabular-nums"><Morph name={docMorph(r.doc).nr} at="mobile">{r.doc.number ?? "Entwurf"}</Morph></span>
                {(expired(r) || r.doc.issueDate) && <span className="tabular-nums">{expired(r) ? `abgelaufen am ${formatDate(r.doc.dueDate)}` : formatDate(r.doc.issueDate)}</span>}
              </>
            ),
          })}
        />
      )}
      {pager("mt-4")}
    </main>
  );
}
