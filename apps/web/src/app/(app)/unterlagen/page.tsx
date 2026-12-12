import type { Metadata } from "next";
import { RECORD_CATEGORIES, RECORD_CATEGORY_KEYS, type RecordCategory, todayLocal } from "@kos/core";
import { and, asc, desc, eq, sql } from "@kos/db";
import { customers, files, records } from "@kos/db/schema";
import Link from "next/link";
import { LinkButton, Panel } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { listHref, PAGE_SIZE, Pager, pageNumber } from "@/components/pager";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/invoices";
import { retentionText } from "@/lib/records";
import { requireOrganization } from "@/lib/session";
import { createRecord } from "./actions";
import { RecordForm } from "./record-form";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Unterlagen" };

export default async function Unterlagen({ searchParams }: { searchParams: Promise<{ q?: string; kategorie?: string; kunde?: string; neu?: string; seite?: string }> }) {
  const sp = await searchParams;
  const { organization } = await requireOrganization();
  const today = todayLocal();
  const q = sp.q?.trim().slice(0, 100) ?? "";
  const cat = sp.kategorie && sp.kategorie in RECORD_CATEGORIES ? (sp.kategorie as RecordCategory) : null;

  const base = and(eq(records.organizationId, organization.id), sql`${records.deletedAt} is null`);
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const filter = and(base,
    cat ? eq(records.category, cat) : undefined,
    q ? sql`(${records.title} ilike ${like} or ${records.note} ilike ${like} or ${customers.name} ilike ${like}
      or exists (select 1 from ${files} f where f.record_id = "records"."id" and f.name ilike ${like}))` : undefined);
  const [[agg], counts, customerRows] = await Promise.all([
    db.select({
      count: sql<number>`count(*)::int`,
      expired: sql<number>`(count(*) filter (where not ${records.keepForever} and ${records.retainUntil} < ${today}))::int`,
    }).from(records).leftJoin(customers, eq(customers.id, records.customerId)).where(filter),
    db.select({ category: records.category, n: sql<number>`count(*)::int` }).from(records).where(base).groupBy(records.category),
    db.select({ id: customers.id, name: customers.name }).from(customers)
      .where(and(eq(customers.organizationId, organization.id), sql`${customers.archivedAt} is null`)).orderBy(asc(customers.name)),
  ]);
  const found = agg?.count ?? 0;
  const page = pageNumber(sp.seite, found);
  const rows = await db.select({
    r: records, customer: customers.name,
    fileCount: sql<number>`(select count(*)::int from ${files} f where f.record_id = "records"."id")`,
  }).from(records).leftJoin(customers, eq(customers.id, records.customerId)).where(filter)
    .orderBy(desc(records.documentDate), desc(records.createdAt)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE);
  const countOf = Object.fromEntries(counts.map((c) => [c.category, c.n]));
  const total = counts.reduce((s, c) => s + c.n, 0);
  const expired = agg?.expired ?? 0;
  const pager = <Pager page={page} total={found} noun="Unterlagen" href={(n) => listHref("/unterlagen", { q: q || null, kategorie: cat, seite: n })} />;
  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { q: q || null, kategorie: cat, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/unterlagen?${s}` : "/unterlagen";
  };

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6">
      <PageHeader title="Unterlagen" action={<LinkButton href="/unterlagen?neu=1#hochladen" primary>Unterlage ablegen</LinkButton>}>
        Alles rund um dein Gewerbe an einem Ort: Gewerbeanmeldung, Finanzamt-Post, Verträge, Versicherungen. Die Dateien liegen in der Datenbank und sind in jeder Sicherung enthalten.
      </PageHeader>

      <details id="hochladen" className="card scroll-mt-4" open={total === 0 || !!sp.kunde || sp.neu === "1"}>
        <summary className="cursor-pointer px-4 py-3 font-medium">+ Unterlage hochladen</summary>
        <div className="border-t border-neutral-200 p-4">
          <RecordForm action={createRecord} customers={customerRows} withFiles today={today} submitLabel="Hochladen"
            values={{ customerId: sp.kunde ?? "", category: cat ?? "sonstiges", documentDate: today, retention: "auto" }} />
        </div>
      </details>

      <form action="/unterlagen" className="flex gap-2">
        {cat && <input type="hidden" name="kategorie" value={cat} />}
        <input type="search" name="q" defaultValue={q} placeholder="Suchen nach Titel, Notiz, Dateiname oder Kunde"
          className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-surface px-3 py-2 text-sm" />
        <button className="btn-secondary">Suchen</button>
      </form>

      <nav className="flex flex-wrap gap-2 text-sm">
        <Link href={qs({ kategorie: null })} className={!cat ? "chip-active" : "chip"}>Alle <span className="opacity-70">{total}</span></Link>
        {RECORD_CATEGORY_KEYS.filter((k) => countOf[k] || k === cat).map((k) => (
          <Link key={k} href={qs({ kategorie: k })} className={k === cat ? "chip-active" : "chip"}>
            {RECORD_CATEGORIES[k].label} <span className="opacity-70">{countOf[k] ?? 0}</span>
          </Link>
        ))}
      </nav>

      {expired > 0 && (
        <Callout tone="warning">
          Bei {expired === 1 ? "einer Unterlage" : `${expired} Unterlagen`} ist die Aufbewahrungsfrist abgelaufen. Du darfst sie löschen, musst aber nicht.
        </Callout>
      )}

      {pager}
      {rows.length === 0 ? (
        <Panel title={q || cat ? "Nichts gefunden" : "Noch leer"}>
          <p className="text-sm text-neutral-600">{q || cat ? "Keine Unterlage passt zu deiner Suche." : "Lade oben deine erste Unterlage hoch, zum Beispiel die Gewerbeanmeldung."}</p>
        </Panel>
      ) : (
        <ul className="divide-y divide-neutral-100 card overflow-hidden">
          {rows.map(({ r, customer, fileCount }) => {
            const ret = retentionText(r, today);
            return (
              <li key={r.id}>
                <Link href={`/unterlagen/${r.id}`} className="flex flex-wrap items-start justify-between gap-2 p-4 text-sm hover:bg-neutral-50">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{r.title}</p>
                    <p className="text-neutral-600">
                      {RECORD_CATEGORIES[r.category as RecordCategory]?.label ?? r.category}
                      {customer ? ` · ${customer}` : ""} · {fileCount} {fileCount === 1 ? "Datei" : "Dateien"}
                    </p>
                    <p className={`text-xs ${ret.tone}`}>{ret.text}</p>
                  </div>
                  <span className="text-muted">{formatDate(r.documentDate)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {pager}
    </main>
  );
}
