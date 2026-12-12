import { addDays, estimateTaxReserve, formatEuro, jobValue, localToUtc, monthBounds, monthsToClose, suggestMatches, summarizeEuer, todayLocal, utcToLocal } from "@kos/core";
import { and, asc, desc, eq, gte, lt, lte, sql } from "@kos/db";
import { appointments, bankTransactions, customers, documentLines, documents, expenses, files, incomes, jobs, monthClosings, organizations } from "@kos/db/schema";
import { loadBankTransactions, loadCandidates, unlinkedBankTx } from "./bank";
import { loadJournal } from "./journal";
import { rebilledExpenseCents } from "./cockpit";
import { db } from "./db";
import { plural } from "./text";

type Organization = typeof organizations.$inferSelect;

/** Wie viele Einträge eine Liste im Monatsabschluss höchstens zeigt; die Zahl stimmt trotzdem. */
const SHOW = 8;

export type CloseItem = { id: string; date: string; title: string; cents?: number; href: string };
export type CloseCheck = {
  key: string;
  /** Was erledigt sein sollte, z. B. „Belege zu allen Ausgaben“. */
  label: string;
  count: number;
  /** Was offen ist, mit Anzahl, z. B. „2 Ausgaben ohne Beleg“. */
  title: string;
  /** Was zu tun ist. */
  hint: string;
  href: string;
  items: CloseItem[];
  /** Nur ein Hinweis, der den Abschluss nicht aufhält. */
  soft?: boolean;
  /** Die eine Aktion je Zeile, z. B. „Beleg anhängen“. */
  action: string;
};

/**
 * Der Monatsabschluss als Schrittfolge (Konzept v3, D4): je Schritt die Prüfpunkte, die dazugehören.
 * Der letzte Schritt zeigt die Zusammenfassung mit Rücklage und schließt ab.
 */
export const CLOSE_STEPS = [
  { title: "Belege", checks: ["receipts"], empty: "Zu jeder Ausgabe gibt es einen Beleg." },
  { title: "Kontoumsätze", checks: ["bank"], empty: "Alle Kontoumsätze sind zugeordnet." },
  { title: "Unbezahltes", checks: ["unpaid", "incomes"], empty: "Alle Ausgaben und Gutschriften sind bezahlt." },
  { title: "Abzurechnendes", checks: ["appointments", "jobsOpen", "unbilled", "drafts"], empty: "Alles ist erledigt und abgerechnet." },
  { title: "Rücklage", checks: [], empty: "" },
] as const;

/** Alle Prüfpunkte eines Monats (JJJJ-MM) mit den offenen Einträgen. */
export async function loadMonthClose(org: Organization, month: string) {
  const { from, to } = monthBounds(month);
  const orgId = org.id;
  const inMonth = (col: Parameters<typeof gte>[0]) => and(gte(col, from), lte(col, to));

  const [bankRows, [latestBank], noReceipt, unpaid, incomesOpen, unbilled, notDone, pastAppointments, drafts, [closing]] = await Promise.all([
    db.select({ id: bankTransactions.id, date: bankTransactions.bookingDate, cents: bankTransactions.amountCents, counterparty: bankTransactions.counterparty, purpose: bankTransactions.purpose })
      .from(bankTransactions)
      .where(and(eq(bankTransactions.organizationId, orgId), inMonth(bankTransactions.bookingDate), sql`${bankTransactions.ignoredAt} is null`, unlinkedBankTx(sql`"bank_transactions"."id"`)))
      .orderBy(asc(bankTransactions.bookingDate)),
    db.select({ date: sql<string | null>`max(${bankTransactions.bookingDate})` }).from(bankTransactions).where(eq(bankTransactions.organizationId, orgId)),
    db.select({ id: expenses.id, date: expenses.date, supplier: expenses.supplier, cents: expenses.grossCents }).from(expenses)
      .where(and(eq(expenses.organizationId, orgId), inMonth(expenses.date), sql`${expenses.cancelledAt} is null`,
        sql`not exists (select 1 from ${files} f where f.expense_id = "expenses"."id")`))
      .orderBy(asc(expenses.date)),
    db.select({ id: expenses.id, date: expenses.date, supplier: expenses.supplier, cents: expenses.grossCents }).from(expenses)
      .where(and(eq(expenses.organizationId, orgId), inMonth(expenses.date), sql`${expenses.cancelledAt} is null and ${expenses.paidOn} is null`))
      .orderBy(asc(expenses.date)),
    db.select({ id: incomes.id, date: incomes.date, payer: incomes.payer, cents: incomes.grossCents }).from(incomes)
      .where(and(eq(incomes.organizationId, orgId), inMonth(incomes.date), sql`${incomes.cancelledAt} is null and ${incomes.receivedOn} is null`))
      .orderBy(asc(incomes.date)),
    // Erledigt, aber in keiner Rechnung (auch keinem Entwurf)
    db.select({ id: jobs.id, date: jobs.date, description: jobs.description, customer: customers.name, quantity: jobs.quantity, unitPriceNetCents: jobs.unitPriceNetCents, expenseCents: rebilledExpenseCents(org.taxMode) })
      .from(jobs).innerJoin(customers, eq(customers.id, jobs.customerId))
      .where(and(eq(jobs.organizationId, orgId), inMonth(jobs.date), eq(jobs.status, "done"),
        sql`not exists (select 1 from ${documentLines} dl join ${documents} d on d.id = dl.document_id where dl.job_id = ${jobs.id} and d.status = 'draft')`))
      .orderBy(asc(jobs.date)),
    db.select({ id: jobs.id, date: jobs.date, description: jobs.description, customer: customers.name })
      .from(jobs).innerJoin(customers, eq(customers.id, jobs.customerId))
      .where(and(eq(jobs.organizationId, orgId), inMonth(jobs.date), eq(jobs.status, "open")))
      .orderBy(asc(jobs.date)),
    db.select({ id: appointments.id, startsAt: appointments.startsAt, title: appointments.title, customer: customers.name })
      .from(appointments).leftJoin(customers, eq(customers.id, appointments.customerId))
      .where(and(eq(appointments.organizationId, orgId), eq(appointments.status, "planned"),
        gte(appointments.startsAt, localToUtc(from, "00:00")), lt(appointments.startsAt, localToUtc(addDays(to, 1), "00:00")),
        lt(appointments.endsAt, new Date()),
        sql`not exists (select 1 from ${jobs} j where j.appointment_id = "appointments"."id")`))
      .orderBy(asc(appointments.startsAt)),
    db.select({ id: documents.id, issueDate: documents.issueDate, createdAt: documents.createdAt, customer: customers.name, cents: documents.grossCents })
      .from(documents).innerJoin(customers, eq(customers.id, documents.customerId))
      .where(and(eq(documents.organizationId, orgId), eq(documents.kind, "invoice"), eq(documents.status, "draft"),
        sql`coalesce(${documents.issueDate}, (${documents.createdAt} at time zone 'Europe/Berlin')::date) <= ${to}`))
      .orderBy(desc(documents.createdAt)),
    db.select().from(monthClosings).where(and(eq(monthClosings.organizationId, orgId), eq(monthClosings.month, month))),
  ]);

  const unbilledCents = unbilled.reduce((s, j) => s + jobValue(j.quantity, j.unitPriceNetCents) + j.expenseCents, 0);
  const checks: CloseCheck[] = [
    {
      key: "appointments", action: "Einsatz anlegen", label: "Zu jedem Termin ein Einsatz", count: pastAppointments.length,
      title: `${plural(pastAppointments.length, "Termin", "Termine")} ohne Einsatz`, hint: "vorbei, aber noch kein Einsatz erfasst", href: "/termine",
      items: pastAppointments.map((a) => ({ id: a.id, date: utcToLocal(a.startsAt).date, title: a.customer ? `${a.title} · ${a.customer}` : a.title, href: `/einsaetze/neu?termin=${a.id}` })),
    },
    {
      key: "jobsOpen", action: "Öffnen", label: "Alle Einsätze erledigt", count: notDone.length,
      title: `${plural(notDone.length, "Einsatz", "Einsätze")} noch nicht erledigt`, hint: "als erledigt markieren, dann lassen sie sich abrechnen", href: "/einsaetze?status=alle",
      items: notDone.map((j) => ({ id: j.id, date: j.date, title: `${j.description} · ${j.customer}`, href: `/einsaetze/${j.id}` })),
    },
    {
      key: "unbilled", action: "Abrechnen", label: "Alle Einsätze abgerechnet", count: unbilled.length,
      title: `${plural(unbilled.length, "Einsatz", "Einsätze")} noch nicht abgerechnet`, hint: `zusammen ${formatEuro(unbilledCents)}`, href: "/einsaetze",
      items: unbilled.map((j) => ({ id: j.id, date: j.date, title: `${j.description} · ${j.customer}`, cents: jobValue(j.quantity, j.unitPriceNetCents) + j.expenseCents, href: `/einsaetze/${j.id}` })),
    },
    {
      key: "drafts", action: "Öffnen", label: "Keine liegengebliebenen Rechnungsentwürfe", count: drafts.length,
      title: `${plural(drafts.length, "Rechnungsentwurf", "Rechnungsentwürfe")} nicht festgeschrieben`, hint: "festschreiben und verschicken oder löschen", href: "/rechnungen?status=entwuerfe",
      items: drafts.map((d) => ({ id: d.id, date: d.issueDate ?? utcToLocal(d.createdAt).date, title: `Entwurf · ${d.customer}`, cents: d.cents, href: `/rechnungen/${d.id}` })),
    },
    {
      key: "receipts", action: "Beleg anhängen", label: "Belege zu allen Ausgaben", count: noReceipt.length,
      title: `${plural(noReceipt.length, "Ausgabe", "Ausgaben")} ohne Beleg`, hint: "Foto oder PDF hochladen; ohne Beleg erkennt das Finanzamt die Ausgabe oft nicht an", href: "/ausgaben",
      items: noReceipt.map((e) => ({ id: e.id, date: e.date, title: e.supplier, cents: e.cents, href: `/ausgaben/${e.id}` })),
    },
    {
      key: "unpaid", action: "Prüfen", label: "Ausgaben bezahlt", count: unpaid.length,
      title: `${plural(unpaid.length, "Ausgabe", "Ausgaben")} nicht als bezahlt markiert`, hint: "zählt erst mit dem Zahltag", href: "/ausgaben?offen=1", soft: true,
      items: unpaid.map((e) => ({ id: e.id, date: e.date, title: e.supplier, cents: e.cents, href: `/ausgaben/${e.id}` })),
    },
    {
      key: "incomes", action: "Zahlung prüfen", label: "Gutschriften eingegangen", count: incomesOpen.length,
      title: `${plural(incomesOpen.length, "Gutschrift", "Gutschriften")} ohne Zahlungseingang`, hint: "zählt erst, wenn das Geld da ist", href: "/einnahmen?offen=1", soft: true,
      items: incomesOpen.map((i) => ({ id: i.id, date: i.date, title: i.payer, cents: i.cents, href: `/einnahmen/${i.id}` })),
    },
    {
      key: "bank", action: "Zuordnen", label: "Kontoumsätze zugeordnet", count: bankRows.length,
      title: `${plural(bankRows.length, "Kontoumsatz", "Kontoumsätze")} nicht zugeordnet`, hint: "einer Rechnung, Ausgabe oder Einnahme zuordnen oder als privat ausblenden", href: "/buchhaltung/bank",
      items: bankRows.map((t) => ({ id: t.id, date: t.date, title: t.counterparty || t.purpose || "Umsatz", cents: t.cents, href: "/buchhaltung/bank" })),
    },
  ];
  for (const c of checks) c.items = c.items.slice(0, SHOW);

  return {
    month,
    from,
    to,
    checks,
    /** Neuester eingelesener Kontoumsatz; liegt er vor Monatsende, fehlt vermutlich ein Kontoauszug. */
    latestBankDate: latestBank?.date ?? null,
    open: checks.filter((c) => c.count > 0 && !c.soft).length,
    closing: closing ?? null,
  };
}

export type MonthClose = Awaited<ReturnType<typeof loadMonthClose>>;

/** Sichere Zuordnungsvorschläge für die offenen Kontoumsätze eines Monats (Betrag und Name passen). */
export async function monthBankSuggestions(orgId: string, from: string, to: string) {
  const [all, candidates] = await Promise.all([loadBankTransactions(orgId), loadCandidates(orgId)]);
  const open = all.filter((r) => !r.payment && !r.expense && !r.income && !r.tx.ignoredAt).map((r) => r.tx);
  const byId = new Map(open.map((t) => [t.id, t]));
  return [...suggestMatches(open, candidates).entries()]
    .filter(([id, m]) => {
      const t = byId.get(id);
      return m.confidence === "sicher" && t && t.bookingDate >= from && t.bookingDate <= to;
    })
    .map(([id, m]) => ({ tx: byId.get(id)!, candidate: m.candidate }))
    .sort((a, b) => a.tx.bookingDate.localeCompare(b.tx.bookingDate));
}

/** Zusammenfassung eines Monats (Zufluss-Prinzip wie die EÜR) und die Rücklage bis Monatsende. */
export async function monthSummary(org: Organization, month: string) {
  const year = Number(month.slice(0, 4));
  const { to } = monthBounds(month);
  const journal = await loadJournal(org.id, year);
  const sum = (rows: typeof journal) => summarizeEuer(rows);
  const thisMonth = sum(journal.filter((r) => r.date.slice(0, 7) === month));
  const reserve = (rows: typeof journal) => estimateTaxReserve({
    profitCents: sum(rows).profit, otherIncomeCents: org.otherIncomeCents, year, churchRate: org.churchTaxRate, tradeTaxRate: org.tradeTaxRate,
  });
  const untilEnd = reserve(journal.filter((r) => r.date <= to));
  const untilBefore = reserve(journal.filter((r) => r.date < `${month}-01`));
  return {
    income: thisMonth.income,
    expenses: thisMonth.expenses,
    profit: thisMonth.profit,
    /** Gewinn des Jahres bis Monatsende (Grundlage der Rücklage) */
    yearProfit: sum(journal.filter((r) => r.date <= to)).profit,
    /** Rücklage für das ganze Jahr bis Monatsende */
    reserve: untilEnd,
    /** Davon kommt in diesem Monat dazu */
    reserveMonthCents: Math.max(0, untilEnd.totalCents - untilBefore.totalCents),
  };
}

/** Noch nicht abgeschlossene, vergangene Monate (ältester zuerst) für Übersicht und Auswahl. */
export async function openMonths(org: Organization, today = todayLocal()) {
  const closed = await db.select({ month: monthClosings.month }).from(monthClosings).where(eq(monthClosings.organizationId, org.id));
  return monthsToClose({ today, startedOn: org.businessStartedOn, fallbackStart: utcToLocal(org.createdAt).date, closed: closed.map((c) => c.month) });
}
