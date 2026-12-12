import type { Metadata } from "next";
import { and, desc, eq, sql } from "@kos/db";
import { addresses, customers, documents, payments } from "@kos/db/schema";
import { formatEuro } from "@kos/core";
import { DataTable, FilterChips, parseSort, sortParam, type Sort } from "@/components/data-table";
import { LinkButton } from "@/components/form";
import { Morph, morphName } from "@/components/motion";
import { PageHeader } from "@/components/page-header";
import { listHref, PAGE_SIZE, Pager, pageNumber } from "@/components/pager";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Kunden" };

// Offen und Ort sind Unterabfragen im select; sortiert wird über ihren Namen in der Ergebnisliste.
const SORT = {
  neu: sql`${customers.createdAt}`,
  name: sql`lower(${customers.name})`,
  nummer: sql`${customers.customerNumber}`,
  ort: sql`city`,
  offen: sql`open`,
};
const DEFAULT_SORT: Sort = { key: "neu", desc: true };

export default async function Kunden({ searchParams }: { searchParams: Promise<{ q?: string; archiv?: string; seite?: string; sort?: string }> }) {
  const sp = await searchParams;
  const { organization } = await requireOrganization();
  const showArchived = sp.archiv === "1";
  const sort = parseSort(sp.sort, Object.keys(SORT), DEFAULT_SORT);
  const term = (sp.q ?? "").trim().slice(0, 100);
  // % und _ sind in ilike Platzhalter; wer danach sucht, meint sie wörtlich.
  const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const matches = and(
    eq(customers.organizationId, organization.id),
    term ? sql`(${customers.name} ilike ${like} or ${customers.customerNumber} ilike ${like} or ${customers.email} ilike ${like})` : undefined,
  );
  const where = and(matches, showArchived ? sql`${customers.archivedAt} is not null` : sql`${customers.archivedAt} is null`);
  const [agg] = await db.select({
    active: sql<number>`(count(*) filter (where ${customers.archivedAt} is null))::int`,
    archived: sql<number>`(count(*) filter (where ${customers.archivedAt} is not null))::int`,
  }).from(customers).where(matches);
  const total = (showArchived ? agg?.archived : agg?.active) ?? 0;
  const page = pageNumber(sp.seite, total);

  const by = SORT[sort.key as keyof typeof SORT];
  const rows = await db
    .select({
      id: customers.id,
      number: customers.customerNumber,
      name: customers.name,
      type: customers.type,
      email: customers.email,
      phone: customers.phone,
      archivedAt: customers.archivedAt,
      // drizzle schreibt Spalten in select-Feldern ohne Tabellennamen; deshalb hier ausdrücklich qualifiziert.
      city: sql<string | null>`(select a.city from ${addresses} a where a.customer_id = "customers"."id" and a.kind = 'billing' limit 1)`.as("city"),
      open: sql<number>`(select coalesce(sum(d.gross_cents - coalesce((select sum(p.amount_cents) from ${payments} p where p.document_id = d.id), 0)), 0)
        from ${documents} d where d.customer_id = "customers"."id" and d.kind = 'invoice' and d.status in ('finalized', 'sent'))::int`.as("open"),
    })
    .from(customers)
    .where(where)
    .orderBy(sort.desc ? sql`${by} desc nulls last` : sql`${by} asc nulls last`, desc(customers.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const sortValue = sortParam(sort, DEFAULT_SORT);
  const href = (p: { archiv?: boolean; sort?: string | null; seite?: number }) =>
    listHref("/kunden", { q: term || null, archiv: p.archiv ? 1 : null, sort: p.sort, seite: p.seite });
  const pager = (className: string) => (
    <Pager page={page} total={total} noun="Kunden" sorted={sortValue !== null} className={className}
      href={(n) => href({ archiv: showArchived, sort: sortValue, seite: n })} />
  );
  type Row = (typeof rows)[number];
  const contact = (c: Row) => c.email ?? c.phone;

  return (
    <main className="mx-auto max-w-6xl p-6">
      <PageHeader title="Kunden" action={<LinkButton href="/kunden/neu" primary>Neuer Kunde</LinkButton>} />

      <form className="mt-4 flex max-w-2xl flex-wrap gap-2" role="search">
        <input
          name="q"
          defaultValue={term}
          placeholder="Name, Kundennummer oder E-Mail"
          aria-label="Kunden suchen"
          className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-surface px-3 py-2 text-sm"
        />
        {showArchived && <input type="hidden" name="archiv" value="1" />}
        {sortValue && <input type="hidden" name="sort" value={sortValue} />}
        <button className="btn-secondary">Suchen</button>
      </form>
      <FilterChips className="mt-4" label="Kunden filtern" items={[
        { href: href({ sort: sortValue }), label: "Aktiv", count: agg?.active ?? 0, active: !showArchived },
        { href: href({ archiv: true, sort: sortValue }), label: "Archiviert", count: agg?.archived ?? 0, active: showArchived },
      ]} />

      {pager("mt-4")}
      {rows.length === 0 ? (
        <EmptyState
          className="mt-8"
          title={term ? "Keine Kunden gefunden." : showArchived ? "Keine archivierten Kunden." : "Noch keine Kunden."}
          action={term || showArchived ? undefined : <LinkButton href="/kunden/neu">Ersten Kunden anlegen</LinkButton>}
        />
      ) : (
        <DataTable
          className="mt-4"
          label={showArchived ? "Archivierte Kunden" : "Kunden"}
          rows={rows}
          rowKey={(c) => c.id}
          href={(c) => `/kunden/${c.id}`}
          sort={sort}
          sortHref={(s) => href({ archiv: showArchived, sort: sortParam(s, DEFAULT_SORT) })}
          columns={[
            {
              key: "name", label: "Name", first: "asc", primary: true, className: "w-full",
              cell: (c) => <><Morph name={morphName("kunde", c.id)} at="lg" className="font-medium">{c.name}</Morph>{c.type === "person" && <span className="ml-2 text-xs text-muted">Privat</span>}</>,
            },
            { key: "nummer", label: "Nummer", first: "asc", className: "whitespace-nowrap tabular-nums text-muted", cell: (c) => c.number },
            { key: "ort", label: "Ort", first: "asc", className: "whitespace-nowrap", cell: (c) => c.city ?? "–" },
            { key: "kontakt", label: "Kontakt", className: "whitespace-nowrap text-neutral-600", cell: (c) => contact(c) ?? "–" },
            {
              key: "offen", label: "Offen", first: "desc", numeric: true, className: "whitespace-nowrap",
              cell: (c) => c.open > 0 ? <span className="font-medium text-amber-800">{formatEuro(c.open)}</span> : <span className="text-muted">–</span>,
            },
          ]}
          mobile={(c) => ({
            title: <Morph name={morphName("kunde", c.id)} at="mobile" className="max-w-full truncate align-bottom">{c.name}</Morph>,
            amount: c.open > 0 ? <span className="text-amber-800">{formatEuro(c.open)} offen</span> : undefined,
            meta: (
              <>
                <span className="tabular-nums">{c.number}</span>
                {c.type === "person" && <span>Privat</span>}
                {[c.city, contact(c)].filter(Boolean).map((x) => <span key={x}>{x}</span>)}
              </>
            ),
          })}
        />
      )}
      {pager("mt-4")}
    </main>
  );
}
