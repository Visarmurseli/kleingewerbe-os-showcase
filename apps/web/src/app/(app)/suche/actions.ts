"use server";
import { formatEuro } from "@kos/core";
import { and, desc, eq, sql } from "@kos/db";
import { addresses, customers, documents, expenses, jobs, records, services } from "@kos/db/schema";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";

/** Ein Treffer der Befehlssuche. kunde: Kunden-Id, damit die Suche „Rechnung für …“ anbieten kann. */
export type Hit = { group: string; label: string; sub?: string; href: string; kunde?: string };

/** Platzhalter der Eingabe entschärfen, damit „50%“ nicht alles findet */
const pattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Betrag aus der Eingabe als Spanne in Cent: „420“ → 420,00 bis 420,99 €, „249,90“ oder „249,90 €“ → genau. */
function amountRange(q: string): [number, number] | null {
  const t = q.trim().replace(/\s*€$/, "");
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(t)) return null;
  const [euro, cent] = t.replace(/\./g, "").split(",");
  const base = Number(euro) * 100;
  if (cent === undefined) return [base, base + 99];
  const exact = base + Number(cent.padEnd(2, "0"));
  return [exact, exact];
}

const DOC_LABEL: Record<string, string> = { invoice: "Rechnung", quote: "Angebot", credit_note: "Gutschrift", cancellation: "Stornorechnung" };

/**
 * Sucht in Kunden, Rechnungen und Angeboten, Einsätzen, Ausgaben, Leistungen und Unterlagen, je höchstens 5 Treffer.
 * ILIKE ohne Index reicht für die Datenmengen eines Kleingewerbes; ein pg_trgm-Index kommt erst, wenn es spürbar langsam wird.
 */
export async function search(input: string): Promise<Hit[]> {
  const q = input.trim().slice(0, 80);
  if (q.length < 2) return [];
  const { organization } = await requireOrganization();
  const org = organization.id;
  const p = pattern(q);
  const cents = amountRange(q);

  const [cs, ds, js, es, ss, rs] = await Promise.all([
    db.select({
      id: customers.id, name: customers.name, number: customers.customerNumber,
      city: sql<string | null>`(select a.city from ${addresses} a where a.customer_id = ${customers.id} order by a.created_at limit 1)`,
    }).from(customers)
      .where(and(eq(customers.organizationId, org), sql`${customers.archivedAt} is null`, sql`(${customers.name} ilike ${p} or ${customers.customerNumber} ilike ${p}
        or ${customers.email} ilike ${p} or exists (select 1 from ${addresses} a where a.customer_id = ${customers.id} and a.city ilike ${p}))`))
      .orderBy(customers.name).limit(5),
    db.select({ id: documents.id, kind: documents.kind, number: documents.number, status: documents.status, gross: documents.grossCents, date: documents.issueDate, customer: customers.name })
      .from(documents).innerJoin(customers, eq(customers.id, documents.customerId))
      .where(and(eq(documents.organizationId, org), cents
        ? sql`(${documents.number} ilike ${p} or ${documents.grossCents} between ${cents[0]} and ${cents[1]})`
        : sql`(${documents.number} ilike ${p} or ${customers.name} ilike ${p})`))
      .orderBy(desc(documents.createdAt)).limit(5),
    db.select({ id: jobs.id, date: jobs.date, description: jobs.description, plate: jobs.licensePlate, from: jobs.fromLocation, to: jobs.toLocation, customer: customers.name })
      .from(jobs).innerJoin(customers, eq(customers.id, jobs.customerId))
      .where(and(eq(jobs.organizationId, org), sql`(${jobs.licensePlate} ilike ${p} or replace(${jobs.licensePlate}, ' ', '') ilike ${pattern(q.replace(/\s+/g, ""))}
        or ${jobs.description} ilike ${p} or ${jobs.fromLocation} ilike ${p} or ${jobs.toLocation} ilike ${p})`))
      .orderBy(desc(jobs.date)).limit(5),
    db.select({ id: expenses.id, date: expenses.date, supplier: expenses.supplier, description: expenses.description, gross: expenses.grossCents })
      .from(expenses)
      .where(and(eq(expenses.organizationId, org), sql`${expenses.cancelledAt} is null`, cents
        ? sql`(${expenses.supplier} ilike ${p} or ${expenses.grossCents} between ${cents[0]} and ${cents[1]})`
        : sql`(${expenses.supplier} ilike ${p} or ${expenses.description} ilike ${p})`))
      .orderBy(desc(expenses.date)).limit(5),
    db.select({ id: services.id, name: services.name, unit: services.unit, price: services.priceNetCents })
      .from(services).where(and(eq(services.organizationId, org), eq(services.active, true), sql`${services.name} ilike ${p}`))
      .orderBy(services.name).limit(5),
    db.select({ id: records.id, title: records.title, date: records.documentDate })
      .from(records).where(and(eq(records.organizationId, org), sql`${records.deletedAt} is null`, sql`(${records.title} ilike ${p} or ${records.note} ilike ${p})`))
      .orderBy(desc(records.documentDate)).limit(5),
  ]);

  return [
    ...cs.map((c) => ({ group: "Kunden", label: c.name, sub: [c.number, c.city].filter(Boolean).join(" · ") || undefined, href: `/kunden/${c.id}`, kunde: c.id })),
    ...ds.map((d) => ({
      group: "Rechnungen und Angebote",
      label: `${d.number ?? `${DOC_LABEL[d.kind]}sentwurf`} · ${d.customer}`,
      sub: [DOC_LABEL[d.kind], formatEuro(d.gross), d.date && formatDate(d.date)].filter(Boolean).join(" · "),
      href: d.kind === "quote" ? `/angebote/${d.id}` : `/rechnungen/${d.id}`,
    })),
    ...js.map((j) => ({
      group: "Einsätze",
      label: `${j.description}${j.plate ? ` (${j.plate})` : ""}`,
      sub: [formatDate(j.date), j.customer, j.from && j.to ? `${j.from} → ${j.to}` : null].filter(Boolean).join(" · "),
      href: `/einsaetze/${j.id}`,
    })),
    ...es.map((e) => ({ group: "Ausgaben", label: e.supplier, sub: [formatDate(e.date), formatEuro(e.gross), e.description].filter(Boolean).join(" · "), href: `/ausgaben/${e.id}` })),
    ...ss.map((s) => ({ group: "Leistungen", label: s.name, sub: `${formatEuro(s.price)} netto je ${s.unit}`, href: `/leistungen/${s.id}` })),
    ...rs.map((r) => ({ group: "Unterlagen", label: r.title, sub: formatDate(r.date), href: `/unterlagen/${r.id}` })),
  ];
}
