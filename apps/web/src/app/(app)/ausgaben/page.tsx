import type { Metadata } from "next";
import { categoryLabel, formatEuro, todayLocal } from "@kos/core";
import { and, desc, eq, gte, lt, sql } from "@kos/db";
import { expenses, files } from "@kos/db/schema";
import Link from "next/link";
import { after } from "next/server";
import { DataTable, FilterChips, parseSort, sortParam, type Sort } from "@/components/data-table";
import { LinkButton } from "@/components/form";
import { IconReceipt } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { listHref, PAGE_SIZE, Pager, pageNumber } from "@/components/pager";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { formatDate } from "@/lib/invoices";
import { fetchMailboxIfDue } from "@/lib/mailbox";
import { requireOrganization } from "@/lib/session";
import { EmptyState, StatusPill } from "@/components/states";
import { Flash } from "@/components/flash";

export const metadata: Metadata = { title: "Ausgaben" };

const SORT = {
  datum: expenses.date,
  haendler: sql`lower(${expenses.supplier})`,
  kategorie: expenses.euerCategory,
  betrag: expenses.grossCents,
};
const DEFAULT_SORT: Sort = { key: "datum", desc: true };
/** „Reisekosten (Bahn, Bus, Taxi, Übernachtung)“ → „Reisekosten“: die Klammer erklärt nur beim Erfassen. */
const shortCategory = (c: string) => categoryLabel(c).replace(/\s*\(.*\)$/, "");

export default async function Ausgaben({ searchParams }: { searchParams: Promise<{ jahr?: string; offen?: string; seite?: string; sort?: string; entwurf?: string }> }) {
  const sp = await searchParams;
  const { organization } = await requireOrganization();
  after(() => fetchMailboxIfDue(organization.id));
  const currentYear = Number(todayLocal().slice(0, 4));
  const year = /^\d{4}$/.test(sp.jahr ?? "") ? Number(sp.jahr) : currentYear;
  const onlyOpen = sp.offen === "1";
  const sort = parseSort(sp.sort, Object.keys(SORT), DEFAULT_SORT);

  const unpaid = sql`${expenses.paidOn} is null and ${expenses.cancelledAt} is null`;
  const where = and(
    eq(expenses.organizationId, organization.id),
    onlyOpen ? unpaid : and(gte(expenses.date, `${year}-01-01`), lt(expenses.date, `${year + 1}-01-01`)),
  );
  // Spalten ausdrücklich qualifizieren: drizzle schreibt in Unterabfragen sonst nur "id".
  const hasReceipt = sql`exists (select 1 from ${files} f where f.expense_id = "expenses"."id")`;
  // Summe und fehlende Belege über alle Ausgaben der Ansicht, nicht nur über die angezeigte Seite
  const [[agg], [open]] = await Promise.all([
    db.select({
      count: sql<number>`count(*)::int`,
      active: sql<number>`(count(*) filter (where ${expenses.cancelledAt} is null))::int`,
      sum: sql<number>`(coalesce(sum(${expenses.grossCents}) filter (where ${expenses.cancelledAt} is null), 0))::int`,
      missing: sql<number>`(count(*) filter (where ${expenses.cancelledAt} is null and not ${hasReceipt}))::int`,
    }).from(expenses).where(where),
    db.select({ count: sql<number>`count(*)::int` }).from(expenses).where(and(eq(expenses.organizationId, organization.id), unpaid)),
  ]);
  const total = agg?.count ?? 0;
  const page = pageNumber(sp.seite, total);
  const by = SORT[sort.key as keyof typeof SORT];
  const rows = await db
    .select({ e: expenses, receipts: sql<number>`(select count(*) from ${files} f where f.expense_id = "expenses"."id")::int` })
    .from(expenses)
    .where(where)
    .orderBy(sort.desc ? sql`${by} desc nulls last` : sql`${by} asc nulls last`, desc(expenses.date), desc(expenses.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const sortValue = sortParam(sort, DEFAULT_SORT);
  const href = (p: { jahr?: number | null; offen?: boolean; sort?: string | null; seite?: number }) =>
    listHref("/ausgaben", { jahr: p.offen || p.jahr === currentYear ? null : p.jahr, offen: p.offen ? 1 : null, sort: p.sort, seite: p.seite });
  const here = { jahr: year, offen: onlyOpen, sort: sortValue };
  const pager = (className: string) => (
    <Pager page={page} total={total} noun="Ausgaben" sorted={sortValue !== null} className={className} href={(n) => href({ ...here, seite: n })} />
  );
  type Row = (typeof rows)[number];
  const status = ({ e }: Row) => e.cancelledAt
    ? <StatusPill>Storniert</StatusPill>
    : !e.paidOn && <StatusPill tone="warning">Unbezahlt</StatusPill>;

  return (
    <main className="mx-auto max-w-6xl p-6">
      <PageHeader title="Ausgaben" action={<LinkButton href="/ausgaben/neu" primary>Ausgabe erfassen</LinkButton>}
        menu={[{ href: "/ausgaben/e-rechnung", label: "E-Rechnung einlesen", sub: "XRechnung oder ZUGFeRD eines Lieferanten" }]} />
      {isUuid(sp.entwurf ?? "") && (
        <Flash param="entwurf">
          Ausgabe gespeichert. Ihr Einsatz stand schon in einem <Link href={`/rechnungen/${sp.entwurf}`} className="link">Rechnungsentwurf</Link>, dort steht sie jetzt direkt darunter.
        </Flash>
      )}
      <FilterChips className="mt-4" label="Ausgaben filtern" items={[
        { href: href({ jahr: year - 1, sort: sortValue }), label: `← ${year - 1}` },
        { href: href({ jahr: year, sort: sortValue }), label: String(year), active: !onlyOpen },
        ...(year < currentYear ? [{ href: href({ jahr: year + 1, sort: sortValue }), label: `${year + 1} →` }] : []),
        { href: href({ offen: true, sort: sortValue }), label: "Unbezahlt", count: open?.count ?? 0, active: onlyOpen },
      ]} />
      {agg!.active > 0 && (
        <p className="mt-4 text-sm text-neutral-600">
          {onlyOpen ? "Unbezahlt" : `Ausgaben ${year}`} <strong className="font-semibold text-fg tabular-nums">{formatEuro(agg!.sum)}</strong>
          {agg!.missing > 0 && <>, davon <span className="text-amber-700">{agg!.missing} ohne Beleg</span></>}
        </p>
      )}
      {pager("mt-4")}
      {rows.length === 0 ? (
        <EmptyState className="mt-8" title={onlyOpen ? "Alles bezahlt." : `Keine Ausgaben in ${year}.`}
          action={onlyOpen ? undefined : <LinkButton href="/ausgaben/neu">Ausgabe erfassen</LinkButton>}>
          {onlyOpen ? "Keine Ausgabe wartet auf deine Zahlung." : "Erfasse zum Beispiel Bahntickets für die Rückfahrt nach einer Überführung."}
        </EmptyState>
      ) : (
        <DataTable
          className="mt-4"
          label="Ausgaben"
          rows={rows}
          rowKey={(r) => r.e.id}
          href={(r) => `/ausgaben/${r.e.id}`}
          sort={sort}
          sortHref={(s) => href({ ...here, sort: sortParam(s, DEFAULT_SORT) })}
          rowClassName={(r) => (r.e.cancelledAt ? "text-muted" : "")}
          columns={[
            { key: "datum", label: "Datum", first: "desc", className: "whitespace-nowrap tabular-nums", cell: (r) => formatDate(r.e.date) },
            {
              key: "haendler", label: "Händler", first: "asc", primary: true, className: "w-full",
              cell: (r) => (
                <>
                  <span className={`font-medium ${r.e.cancelledAt ? "line-through" : ""}`}>{r.e.supplier}</span>
                  {r.e.description && <span className="block text-xs text-muted">{r.e.description}</span>}
                </>
              ),
            },
            { key: "kategorie", label: "Kategorie", first: "asc", className: "whitespace-nowrap", cell: (r) => shortCategory(r.e.euerCategory) },
            { key: "status", label: "Status", className: "whitespace-nowrap", cell: status },
            {
              key: "beleg", label: "Beleg", className: "whitespace-nowrap",
              cell: (r) => r.receipts > 0 ? (
                <span className="inline-flex items-center gap-1 text-muted">
                  <IconReceipt width={16} height={16} />{r.receipts > 1 ? r.receipts : <span className="sr-only">vorhanden</span>}
                </span>
              ) : !r.e.cancelledAt && (
                <Link href={`/ausgaben/${r.e.id}#beleg`} className="relative z-10 inline-flex items-center gap-1 text-amber-700 underline decoration-amber-700/40 underline-offset-2 hover:decoration-amber-700">
                  <IconReceipt width={16} height={16} />Beleg anhängen
                </Link>
              ),
            },
            {
              key: "betrag", label: "Betrag", first: "desc", numeric: true, className: "whitespace-nowrap",
              cell: (r) => <span className={r.e.cancelledAt ? "line-through" : ""}>{formatEuro(r.e.grossCents)}</span>,
            },
          ]}
          mobile={(r) => ({
            title: <span className={r.e.cancelledAt ? "line-through" : ""}>{r.e.supplier}</span>,
            amount: <span className={r.e.cancelledAt ? "line-through" : ""}>{formatEuro(r.e.grossCents)}</span>,
            meta: (
              <>
                {status(r)}
                <span className="tabular-nums">{formatDate(r.e.date)}</span>
                <span>{r.e.description || shortCategory(r.e.euerCategory)}</span>
                {!r.e.cancelledAt && r.receipts === 0 && <span className="text-amber-700">kein Beleg</span>}
              </>
            ),
          })}
        />
      )}
      {pager("mt-4")}
    </main>
  );
}
