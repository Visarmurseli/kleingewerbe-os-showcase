import type { Metadata } from "next";
import { formatEuro, todayLocal } from "@kos/core";
import { and, desc, eq, gte, lt, sql } from "@kos/db";
import { files, incomes, jobs } from "@kos/db/schema";
import Link from "next/link";
import { DataTable, FilterChips, parseSort, sortParam, type Sort } from "@/components/data-table";
import { LinkButton } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { listHref, PAGE_SIZE, Pager, pageNumber } from "@/components/pager";
import { db } from "@/lib/db";
import { INCOME_KINDS } from "@/lib/income-labels";
import { formatDate } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";
import { plural } from "@/lib/text";
import { EmptyState, StatusPill } from "@/components/states";
import { Flash } from "@/components/flash";

export const metadata: Metadata = { title: "Einnahmen" };

const SORT = {
  datum: incomes.date,
  zahler: sql`lower(${incomes.payer})`,
  eingang: incomes.receivedOn,
  betrag: incomes.grossCents,
};
const DEFAULT_SORT: Sort = { key: "datum", desc: true };

export default async function Einnahmen({ searchParams }: { searchParams: Promise<{ jahr?: string; offen?: string; seite?: string; sort?: string; gespeichert?: string }> }) {
  const sp = await searchParams;
  const { organization } = await requireOrganization();
  const currentYear = Number(todayLocal().slice(0, 4));
  const year = /^\d{4}$/.test(sp.jahr ?? "") ? Number(sp.jahr) : currentYear;
  const onlyOpen = sp.offen === "1";
  const sort = parseSort(sp.sort, Object.keys(SORT), DEFAULT_SORT);

  const notReceived = sql`${incomes.receivedOn} is null and ${incomes.cancelledAt} is null`;
  const where = and(
    eq(incomes.organizationId, organization.id),
    onlyOpen ? notReceived : and(gte(incomes.date, `${year}-01-01`), lt(incomes.date, `${year + 1}-01-01`)),
  );
  // Summen über alle Einnahmen der Ansicht, nicht nur über die angezeigte Seite
  const [[agg], [open]] = await Promise.all([
    db.select({
      count: sql<number>`count(*)::int`,
      active: sql<number>`(count(*) filter (where ${incomes.cancelledAt} is null))::int`,
      sum: sql<number>`(coalesce(sum(${incomes.grossCents}) filter (where ${incomes.cancelledAt} is null), 0))::int`,
      other: sql<number>`(coalesce(sum(${incomes.grossCents}) filter (where ${incomes.cancelledAt} is null and ${incomes.kind} = 'other'), 0))::int`,
    }).from(incomes).where(where),
    db.select({ count: sql<number>`count(*)::int` }).from(incomes).where(and(eq(incomes.organizationId, organization.id), notReceived)),
  ]);
  const total = agg?.count ?? 0;
  const page = pageNumber(sp.seite, total);
  const by = SORT[sort.key as keyof typeof SORT];
  const rows = await db
    .select({
      i: incomes,
      receipts: sql<number>`(select count(*) from ${files} f where f.income_id = "incomes"."id")::int`,
      jobs: sql<number>`(select count(*) from ${jobs} j where j.income_id = "incomes"."id")::int`,
    })
    .from(incomes)
    .where(where)
    .orderBy(sort.desc ? sql`${by} desc nulls last` : sql`${by} asc nulls first`, desc(incomes.date), desc(incomes.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const sortValue = sortParam(sort, DEFAULT_SORT);
  const href = (p: { jahr?: number | null; offen?: boolean; sort?: string | null; seite?: number }) =>
    listHref("/einnahmen", { jahr: p.offen || p.jahr === currentYear ? null : p.jahr, offen: p.offen ? 1 : null, sort: p.sort, seite: p.seite });
  const here = { jahr: year, offen: onlyOpen, sort: sortValue };
  const pager = (className: string) => (
    <Pager page={page} total={total} noun="Einnahmen" sorted={sortValue !== null} className={className} href={(n) => href({ ...here, seite: n })} />
  );
  const saved = sp.gespeichert !== undefined ? Number(sp.gespeichert) || 0 : null;
  type Row = (typeof rows)[number];
  const details = (r: Row) =>
    [INCOME_KINDS[r.i.kind].short + (r.i.reference ? ` ${r.i.reference}` : ""), r.i.description, r.jobs > 0 ? plural(r.jobs, "Einsatz", "Einsätze") : null].filter(Boolean).join(" · ");
  const status = ({ i }: Row) => i.cancelledAt
    ? <StatusPill>Storniert</StatusPill>
    : i.receivedOn ? <span className="tabular-nums">{formatDate(i.receivedOn)}</span> : <StatusPill tone="warning">Noch offen</StatusPill>;

  return (
    <main className="mx-auto max-w-6xl p-6">
      <PageHeader title="Einnahmen ohne Rechnung" action={<LinkButton href="/einnahmen/neu" primary>Einnahme erfassen</LinkButton>}>
        Geld, für das du keine eigene Rechnung schreibst: Gutschriften von Auftraggebern, Barzahlungen ohne Rechnung, Schadensersatz.
        Zahlungen auf deine Rechnungen erfasst du bei der <Link href="/rechnungen" className="link">Rechnung</Link> oder über den <Link href="/buchhaltung/bank" className="link">Kontoauszug</Link>.
      </PageHeader>
      {saved !== null && (
        <Flash param="gespeichert">
          Einnahme gespeichert.{saved > 0 && ` ${plural(saved, "Einsatz ist", "Einsätze sind")} damit abgerechnet.`}
        </Flash>
      )}
      <FilterChips className="mt-4" label="Einnahmen filtern" items={[
        { href: href({ jahr: year - 1, sort: sortValue }), label: `← ${year - 1}` },
        { href: href({ jahr: year, sort: sortValue }), label: String(year), active: !onlyOpen },
        ...(year < currentYear ? [{ href: href({ jahr: year + 1, sort: sortValue }), label: `${year + 1} →` }] : []),
        { href: href({ offen: true, sort: sortValue }), label: "Noch nicht eingegangen", count: open?.count ?? 0, active: onlyOpen },
      ]} />
      {agg!.active > 0 && (
        <p className="mt-4 text-sm text-neutral-600">
          {onlyOpen ? "Noch nicht eingegangen" : `Einnahmen ${year}`} <strong className="font-semibold text-fg tabular-nums">{formatEuro(agg!.sum)}</strong>
          {agg!.other > 0 && <>, davon kein Umsatz <span className="tabular-nums">{formatEuro(agg!.other)}</span></>}
        </p>
      )}
      {pager("mt-4")}
      {rows.length === 0 ? (
        <EmptyState className="mt-8" title={onlyOpen ? "Alles eingegangen." : `Keine Einnahmen ohne Rechnung in ${year}.`}>
          Rechnet ein Auftraggeber per Gutschrift ab, erfasst du sie hier und markierst damit die Einsätze als abgerechnet.
        </EmptyState>
      ) : (
        <DataTable
          className="mt-4"
          label="Einnahmen ohne Rechnung"
          rows={rows}
          rowKey={(r) => r.i.id}
          href={(r) => `/einnahmen/${r.i.id}`}
          sort={sort}
          sortHref={(s) => href({ ...here, sort: sortParam(s, DEFAULT_SORT) })}
          rowClassName={(r) => (r.i.cancelledAt ? "text-muted" : "")}
          columns={[
            { key: "datum", label: "Datum", first: "desc", className: "whitespace-nowrap tabular-nums", cell: (r) => formatDate(r.i.date) },
            {
              key: "zahler", label: "Von", first: "asc", primary: true, className: "w-full",
              cell: (r) => (
                <>
                  <span className={`font-medium ${r.i.cancelledAt ? "line-through" : ""}`}>{r.i.payer}</span>
                  <span className="block text-xs text-muted">{details(r)}</span>
                </>
              ),
            },
            { key: "eingang", label: "Eingegangen", first: "desc", className: "whitespace-nowrap", cell: status },
            {
              key: "beleg", label: "Beleg", className: "whitespace-nowrap",
              cell: (r) => r.receipts > 0
                ? <span className="text-muted">{plural(r.receipts, "Beleg", "Belege")}</span>
                : !r.i.cancelledAt && <span className="text-amber-700">fehlt</span>,
            },
            {
              key: "betrag", label: "Betrag", first: "desc", numeric: true, className: "whitespace-nowrap",
              cell: (r) => <span className={r.i.cancelledAt ? "line-through" : ""}>{formatEuro(r.i.grossCents)}</span>,
            },
          ]}
          mobile={(r) => ({
            title: <span className={r.i.cancelledAt ? "line-through" : ""}>{r.i.payer}</span>,
            amount: <span className={r.i.cancelledAt ? "line-through" : ""}>{formatEuro(r.i.grossCents)}</span>,
            meta: (
              <>
                {(r.i.cancelledAt || !r.i.receivedOn) && status(r)}
                <span className="tabular-nums">{formatDate(r.i.date)}</span>
                <span>{details(r)}</span>
                {!r.i.cancelledAt && r.receipts === 0 && <span className="text-amber-700">kein Beleg</span>}
              </>
            ),
          })}
        />
      )}
      {pager("mt-4")}
    </main>
  );
}
