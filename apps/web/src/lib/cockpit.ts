import { addDays, estimateTaxReserve, isFoundingYear, jobValue, kleinunternehmerStatus, localToUtc, summarizeEuer } from "@kos/core";
import { and, asc, eq, gte, inArray, lt, sql } from "@kos/db";
import {
  appointments,
  bankTransactions,
  customers,
  documentLines,
  documents,
  dunningNotices,
  expenses,
  files,
  jobs,
  organizations,
  payments,
  services,
  smtpSettings,
} from "@kos/db/schema";
import { unlinkedBankTx } from "./bank";
import { db } from "./db";
import { loadJournal, revenueOfYear } from "./journal";

type Organization = typeof organizations.$inferSelect;

/** Summe der Ausgaben eines Einsatzes, die mit ihm auf die Rechnung kommen (Kleinunternehmer brutto, sonst netto). */
export const rebilledExpenseCents = (taxMode: "kleinunternehmer" | "regel") => sql<number>`coalesce((
  select sum(${taxMode === "kleinunternehmer" ? sql`e.gross_cents` : sql`e.net_cents`}) from ${expenses} e
  where e.job_id = "jobs"."id" and e.rebill and e.cancelled_at is null
    and not exists (select 1 from ${documentLines} edl join ${documents} ed on ed.id = edl.document_id where edl.expense_id = e.id and ed.status <> 'cancelled')
), 0)::int`;

/** Vorbei, aber noch kein Einsatz erfasst (letzte 30 Tage) */
export function loadPastWithoutJob(orgId: string, today: string, now = new Date()) {
  return db.select({ id: appointments.id, title: appointments.title, startsAt: appointments.startsAt, customer: customers.name })
    .from(appointments)
    .leftJoin(customers, eq(appointments.customerId, customers.id))
    .where(and(
      eq(appointments.organizationId, orgId),
      eq(appointments.status, "planned"),
      lt(appointments.endsAt, now),
      gte(appointments.startsAt, localToUtc(addDays(today, -30), "00:00")),
      sql`not exists (select 1 from ${jobs} j where j.appointment_id = "appointments"."id")`,
    ))
    .orderBy(asc(appointments.startsAt))
    .limit(5);
}

/** Festgeschriebene Rechnungen mit offenem Betrag, nach Fälligkeit */
export async function loadOpenInvoices(orgId: string) {
  const paidSum = sql<number>`coalesce((select sum(p.amount_cents) from ${payments} p where p.document_id = "documents"."id"), 0)::int`;
  const dunningLevel = sql<number | null>`(select max(dn.level) from ${dunningNotices} dn where dn.document_id = "documents"."id")`;
  const rows = await db.select({ id: documents.id, number: documents.number, dueDate: documents.dueDate, grossCents: documents.grossCents, paid: paidSum, dunningLevel, customer: customers.name })
    .from(documents)
    .innerJoin(customers, eq(documents.customerId, customers.id))
    .where(and(eq(documents.organizationId, orgId), eq(documents.kind, "invoice"), inArray(documents.status, ["finalized", "sent"])))
    .orderBy(asc(documents.dueDate))
    .limit(500);
  return rows.map((r) => ({ ...r, open: r.grossCents - r.paid })).filter((r) => r.open > 0);
}

export function overdueOf(open: Awaited<ReturnType<typeof loadOpenInvoices>>, today: string) {
  return open
    .filter((r) => r.dueDate && r.dueDate < today)
    .map((r) => ({ ...r, daysOverdue: Math.round((Date.parse(today) - Date.parse(r.dueDate!)) / 86_400_000) }));
}

export type SetupStep = { key: string; label: string; hint?: string; href: string; done: boolean };

/** Alles, was die Startseite zeigt: heute fällig, abzurechnen, offen, Grenzen, Einrichtung. */
export async function loadCockpit(org: Organization, opts: { today: string; now?: Date; twoFactorEnabled: boolean }) {
  const { today } = opts;
  const now = opts.now ?? new Date();
  const year = Number(today.slice(0, 4));
  const orgId = org.id;

  const [
    upcoming,
    pastWithoutJob,
    unbilledRows,
    openInvoiceRows,
    [drafts],
    quoteRows,
    [bankOpen],
    [expensesUnpaid],
    [expensesNoReceipt],
    journal,
    prevRevenue,
    [smtp],
    [serviceCount],
    [customerCount],
  ] = await Promise.all([
    // Termine von heute bis in 7 Tagen
    db.select({ id: appointments.id, title: appointments.title, startsAt: appointments.startsAt, endsAt: appointments.endsAt, status: appointments.status, location: appointments.location, toLocation: appointments.toLocation, customer: customers.name })
      .from(appointments)
      .leftJoin(customers, eq(appointments.customerId, customers.id))
      .where(and(
        eq(appointments.organizationId, orgId),
        sql`${appointments.status} <> 'cancelled'`,
        gte(appointments.startsAt, localToUtc(today, "00:00")),
        lt(appointments.startsAt, localToUtc(addDays(today, 8), "00:00")),
      ))
      .orderBy(asc(appointments.startsAt))
      .limit(12),
    loadPastWithoutJob(orgId, today, now),
    // Erledigte Einsätze, die noch in keiner Rechnung (auch keinem Entwurf) stehen, samt weiterberechneter Ausgaben (Rückfahrt)
    db.select({
      customerId: jobs.customerId, customer: customers.name, quantity: jobs.quantity, unitPriceNetCents: jobs.unitPriceNetCents, date: jobs.date,
      expenseCents: rebilledExpenseCents(org.taxMode),
    })
      .from(jobs)
      .innerJoin(customers, eq(jobs.customerId, customers.id))
      .where(and(
        eq(jobs.organizationId, orgId),
        eq(jobs.status, "done"),
        sql`not exists (select 1 from ${documentLines} dl join ${documents} d on d.id = dl.document_id where dl.job_id = ${jobs.id} and d.status = 'draft')`,
      ))
      .orderBy(asc(jobs.date))
      .limit(1000),
    loadOpenInvoices(orgId),
    db.select({ count: sql<number>`count(*)::int` }).from(documents)
      .where(and(eq(documents.organizationId, orgId), eq(documents.kind, "invoice"), eq(documents.status, "draft"))),
    db.select({ dueDate: documents.dueDate }).from(documents)
      .where(and(eq(documents.organizationId, orgId), eq(documents.kind, "quote"), inArray(documents.status, ["finalized", "sent"]))),
    db.select({ count: sql<number>`count(*)::int` }).from(bankTransactions).where(and(
      eq(bankTransactions.organizationId, orgId), sql`${bankTransactions.ignoredAt} is null`, unlinkedBankTx(sql`"bank_transactions"."id"`),
    )),
    db.select({ count: sql<number>`count(*)::int`, sum: sql<number>`coalesce(sum(${expenses.grossCents}), 0)::int` }).from(expenses)
      .where(and(eq(expenses.organizationId, orgId), sql`${expenses.paidOn} is null and ${expenses.cancelledAt} is null`)),
    db.select({ count: sql<number>`count(*)::int` }).from(expenses).where(and(
      eq(expenses.organizationId, orgId), sql`${expenses.cancelledAt} is null`,
      sql`extract(year from ${expenses.date}) = ${year}`,
      sql`not exists (select 1 from ${files} f where f.expense_id = "expenses"."id")`,
    )),
    loadJournal(orgId, year),
    revenueOfYear(orgId, year - 1),
    db.select({ id: smtpSettings.id }).from(smtpSettings).where(eq(smtpSettings.organizationId, orgId)),
    db.select({ count: sql<number>`count(*)::int` }).from(services).where(eq(services.organizationId, orgId)),
    db.select({ count: sql<number>`count(*)::int` }).from(customers).where(eq(customers.organizationId, orgId)),
  ]);

  // Abzurechnen je Kunde
  const unbilledMap = new Map<string, { customerId: string; name: string; count: number; sum: number; since: string }>();
  for (const r of unbilledRows) {
    const g = unbilledMap.get(r.customerId) ?? { customerId: r.customerId, name: r.customer, count: 0, sum: 0, since: r.date };
    g.count += 1;
    g.sum += jobValue(r.quantity, r.unitPriceNetCents) + r.expenseCents;
    unbilledMap.set(r.customerId, g);
  }
  const unbilled = [...unbilledMap.values()].sort((a, b) => b.sum - a.sum);

  const open = openInvoiceRows;
  const overdue = overdueOf(open, today);

  const euer = summarizeEuer(journal);
  const reserve = estimateTaxReserve({
    profitCents: euer.profit, otherIncomeCents: org.otherIncomeCents, year, churchRate: org.churchTaxRate, tradeTaxRate: org.tradeTaxRate,
  });
  const ku = org.taxMode === "kleinunternehmer"
    ? kleinunternehmerStatus(prevRevenue, euer.revenue, { foundingYear: isFoundingYear(org.businessStartedOn, year) })
    : null;

  const hasAddress = Boolean(org.street && org.postalCode && org.city);
  const setup: SetupStep[] = [
    { key: "address", label: "Firmenanschrift eintragen", hint: "Pflichtangabe auf jeder Rechnung.", href: "/einstellungen/firma", done: hasAddress },
    { key: "bank", label: "Bankverbindung eintragen", hint: "Damit deine Kunden wissen, wohin sie zahlen.", href: "/einstellungen/bank", done: Boolean(org.iban) },
    {
      key: "taxNumber",
      label: "Steuernummer eintragen, sobald sie da ist",
      hint: "Bis dahin gehen nur Rechnungen bis 250 € brutto.",
      href: "/einstellungen/steuer",
      done: Boolean(org.taxNumber || org.vatId),
    },
    ...(org.taxMode === "kleinunternehmer"
      ? [{ key: "start", label: "Tätigkeitsbeginn eintragen", hint: "Im Gründungsjahr gilt eine niedrigere Umsatzgrenze.", href: "/einstellungen/steuer", done: Boolean(org.businessStartedOn) }]
      : []),
    { key: "service", label: "Erste Leistung anlegen", hint: "Deine Preisliste, z. B. Überführung pauschal oder je km.", href: "/leistungen", done: (serviceCount?.count ?? 0) > 0 },
    { key: "customer", label: "Ersten Kunden anlegen", href: "/kunden/neu", done: (customerCount?.count ?? 0) > 0 },
    { key: "smtp", label: "E-Mail-Versand einrichten", hint: "Rechnungen direkt aus dem Programm verschicken.", href: "/einstellungen/e-mail", done: Boolean(smtp) },
    { key: "2fa", label: "Zwei-Faktor-Anmeldung einschalten", hint: "Schützt deine Buchhaltung, falls dein Passwort bekannt wird.", href: "/einstellungen/sicherheit", done: opts.twoFactorEnabled },
  ];

  const quotesExpired = quoteRows.filter((q) => q.dueDate && q.dueDate < today).length;

  return {
    year,
    upcoming,
    pastWithoutJob,
    unbilled,
    unbilledSum: unbilled.reduce((s, g) => s + g.sum, 0),
    open: { count: open.length, sum: open.reduce((s, r) => s + r.open, 0) },
    overdue,
    overdueSum: overdue.reduce((s, r) => s + r.open, 0),
    drafts: drafts?.count ?? 0,
    quotes: { open: quoteRows.length - quotesExpired, expired: quotesExpired },
    bankOpen: bankOpen?.count ?? 0,
    expensesUnpaid: { count: expensesUnpaid?.count ?? 0, sum: expensesUnpaid?.sum ?? 0 },
    expensesNoReceipt: expensesNoReceipt?.count ?? 0,
    euer,
    reserve,
    ku,
    canInvoiceOver250: Boolean(org.taxNumber || org.vatId),
    setup,
  };
}

export type Cockpit = Awaited<ReturnType<typeof loadCockpit>>;
