import type { Metadata } from "next";
import { estimateTaxReserve, formatEuro, isFoundingYear, KLEINUNTERNEHMER_GRENZE_LAUFEND, KLEINUNTERNEHMER_GRENZE_VORJAHR, kleinunternehmerStatus, summarizeEuer, todayLocal } from "@kos/core";
import { and, eq, sql } from "@kos/db";
import { bankTransactions, documents, expenses, files, incomes, payments } from "@kos/db/schema";
import Link from "next/link";
import { LinkButton, Panel } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { TaxReserveDetails } from "@/components/tax-reserve";
import { unlinkedBankTx } from "@/lib/bank";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";
import { plural } from "@/lib/text";
import { loadJournal, revenueOfYear } from "@/lib/journal";

export const metadata: Metadata = { title: "Buchhaltung" };

const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

export default async function Buchhaltung({ searchParams }: { searchParams: Promise<{ jahr?: string }> }) {
  const sp = await searchParams;
  const { organization } = await requireOrganization();
  const currentYear = Number(todayLocal().slice(0, 4));
  const year = /^\d{4}$/.test(sp.jahr ?? "") ? Number(sp.jahr) : currentYear;
  const journal = await loadJournal(organization.id, year);
  const s = summarizeEuer(journal);
  const isKu = organization.taxMode === "kleinunternehmer";

  const [prevRevenue, [openInvoices], [unpaid], [noReceipt], [bankOpen], [incomesOpen]] = await Promise.all([
    revenueOfYear(organization.id, year - 1),
    db.select({
      count: sql<number>`count(*)::int`,
      sum: sql<number>`coalesce(sum(${documents.grossCents} - coalesce((select sum(p.amount_cents) from ${payments} p where p.document_id = "documents"."id"), 0)), 0)::int`,
    }).from(documents).where(and(eq(documents.organizationId, organization.id), sql`${documents.status} in ('finalized','sent')`, eq(documents.kind, "invoice"))),
    db.select({ count: sql<number>`count(*)::int` }).from(expenses)
      .where(and(eq(expenses.organizationId, organization.id), sql`${expenses.paidOn} is null and ${expenses.cancelledAt} is null`)),
    db.select({ count: sql<number>`count(*)::int` }).from(expenses).where(and(
      eq(expenses.organizationId, organization.id), sql`${expenses.cancelledAt} is null`,
      sql`extract(year from ${expenses.date}) = ${year}`,
      sql`not exists (select 1 from ${files} f where f.expense_id = "expenses"."id")`,
    )),
    db.select({ count: sql<number>`count(*)::int` }).from(bankTransactions).where(and(
      eq(bankTransactions.organizationId, organization.id), sql`${bankTransactions.ignoredAt} is null`, unlinkedBankTx(sql`"bank_transactions"."id"`),
    )),
    db.select({ count: sql<number>`count(*)::int`, sum: sql<number>`coalesce(sum(${incomes.grossCents}), 0)::int` }).from(incomes)
      .where(and(eq(incomes.organizationId, organization.id), sql`${incomes.receivedOn} is null and ${incomes.cancelledAt} is null`)),
  ]);
  // Für die Kleinunternehmergrenze zählt nur der Umsatz, nicht z. B. Schadensersatz.
  const ku = kleinunternehmerStatus(prevRevenue, s.revenue, { foundingYear: isFoundingYear(organization.businessStartedOn, year) });
  const shareNextYear = Math.min(1, s.revenue / KLEINUNTERNEHMER_GRENZE_VORJAHR);
  const maxMonth = Math.max(1, ...s.byMonth.map((m) => Math.max(m.income, m.expenses)));

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6">
      <PageHeader title={`Buchhaltung ${year}`} action={<LinkButton href="/buchhaltung/monatsabschluss" primary>Monatsabschluss</LinkButton>}
        menu={[
          { href: `/buchhaltung/euer?jahr=${year}`, label: "Anlage EÜR", sub: `Werte für Mein ELSTER, ${year}` },
          { href: `/buchhaltung/export?jahr=${year}`, label: "Journal als CSV", sub: "alle Buchungen des Jahres", file: true },
        ]} />
      <nav aria-label="Jahr" className="flex flex-wrap gap-2">
        <LinkButton href={`/buchhaltung?jahr=${year - 1}`}>← {year - 1}</LinkButton>
        {year < currentYear && <LinkButton href={`/buchhaltung?jahr=${year + 1}`}>{year + 1} →</LinkButton>}
      </nav>

      <section className="grid gap-3 sm:grid-cols-3">
        {[["Einnahmen", s.income, ""], ["Ausgaben", s.expenses, ""], ["Gewinn", s.profit, s.profit < 0 ? "text-red-700" : "text-green-700"]].map(([label, v, cls]) => (
          <div key={label as string} className="card p-4">
            <p className="text-sm text-neutral-600">{label}</p>
            <p className={`mt-1 text-2xl font-semibold tabular-nums ${cls}`}>{formatEuro(v as number)}</p>
          </div>
        ))}
      </section>
      <p className="text-xs text-muted">
        Einnahmen-Überschuss-Rechnung nach Zahlungsdatum: Es zählt, was {year} tatsächlich eingegangen und bezahlt wurde.
        {!isKu && ` Umsatzsteuer vereinnahmt ${formatEuro(s.vatCollected)}, Vorsteuer gezahlt ${formatEuro(s.vatPaid)}.`}
      </p>

      <div id="ruecklage" className="scroll-mt-20">
        <Panel title={`Steuer-Rücklage ${year}`}>
          <TaxReserveDetails year={year} profitCents={s.profit} r={estimateTaxReserve({
            profitCents: s.profit, otherIncomeCents: organization.otherIncomeCents, year,
            churchRate: organization.churchTaxRate, tradeTaxRate: organization.tradeTaxRate,
          })} />
        </Panel>
      </div>

      {(openInvoices!.count > 0 || unpaid!.count > 0 || noReceipt!.count > 0 || bankOpen!.count > 0 || incomesOpen!.count > 0) && (
        <Panel title="Zu erledigen">
          <ul className="space-y-1 text-sm">
            {bankOpen!.count > 0 && <li><Link href="/buchhaltung/bank" className="link">{plural(bankOpen!.count, "Kontoumsatz", "Kontoumsätze")}</Link> noch nicht zugeordnet</li>}
            {openInvoices!.count > 0 && <li><Link href="/rechnungen" className="link">{plural(openInvoices!.count, "offene Rechnung", "offene Rechnungen")}</Link> über {formatEuro(openInvoices!.sum)}</li>}
            {incomesOpen!.count > 0 && <li><Link href="/einnahmen?offen=1" className="link">{plural(incomesOpen!.count, "Gutschrift oder Einnahme", "Gutschriften oder Einnahmen")}</Link> über {formatEuro(incomesOpen!.sum)} noch nicht eingegangen</li>}
            {unpaid!.count > 0 && <li><Link href="/ausgaben?offen=1" className="link">{plural(unpaid!.count, "unbezahlte Ausgabe", "unbezahlte Ausgaben")}</Link> (zählen erst, wenn sie bezahlt sind)</li>}
            {noReceipt!.count > 0 && <li><Link href={`/ausgaben?jahr=${year}`} className="link">{plural(noReceipt!.count, "Ausgabe", "Ausgaben")} ohne Beleg</Link>: Ohne Beleg erkennt das Finanzamt die Ausgabe oft nicht an.</li>}
          </ul>
        </Panel>
      )}

      {isKu && (
        <Panel title="Kleinunternehmergrenze">
          <p className="text-sm">
            Umsatz {year}: <strong>{formatEuro(s.revenue)}</strong>.{" "}
            {ku.foundingYear
              ? `${year} ist dein Gründungsjahr: Bis ${formatEuro(KLEINUNTERNEHMER_GRENZE_VORJAHR)} Umsatz bleibst du Kleinunternehmer.`
              : `Bleibst du im ganzen Jahr unter ${formatEuro(KLEINUNTERNEHMER_GRENZE_VORJAHR)}, bleibst du auch ${year + 1} Kleinunternehmer. Im laufenden Jahr gilt die Grenze von ${formatEuro(KLEINUNTERNEHMER_GRENZE_LAUFEND)}.`}
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100">
            <div className={`h-2 rounded-full ${!ku.eligible ? "bg-red-600" : shareNextYear >= 0.8 ? "bg-amber-500" : "bg-accent"}`} style={{ width: `${shareNextYear * 100}%` }} />
          </div>
          {!organization.businessStartedOn && (
            <p className="mt-2 text-xs text-neutral-600"><Link href="/einstellungen/steuer" className="link">Tätigkeitsbeginn eintragen</Link>, damit im Gründungsjahr die richtige Grenze gilt.</p>
          )}
          {!ku.eligible && <p className="mt-2 text-sm text-red-700">Die Grenze ist überschritten. Bitte sprich mit dem Finanzamt oder einem Steuerberater und stelle in den Firmendaten auf Regelbesteuerung um.</p>}
        </Panel>
      )}

      <Panel title="Nach Kategorie">
        {s.byCategory.length === 0 ? (
          <p className="text-sm text-neutral-600">Noch keine Buchungen in {year}. Bezahlte Rechnungen, eingegangene Gutschriften und bezahlte Ausgaben erscheinen hier automatisch.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-neutral-100">
              {s.byCategory.map((c) => (
                <tr key={`${c.direction}-${c.category}`}>
                  <td className="py-1.5">{c.label}</td>
                  <td className="py-1.5 text-xs text-muted">{c.direction === "income" ? "Einnahme" : "Ausgabe"}</td>
                  <td className="py-1.5 text-right tabular-nums">{formatEuro(c.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title="Nach Monat">
        <div className="space-y-1.5 text-sm">
          {s.byMonth.map((m) => (
            <div key={m.month} className="grid grid-cols-[2.5rem_1fr_6rem] items-center gap-2 sm:grid-cols-[3rem_1fr_7rem_7rem]">
              <span className="text-neutral-600">{MONTHS[m.month - 1]}</span>
              <div className="space-y-0.5">
                <div className="h-1.5 rounded-full bg-accent" style={{ width: `${(m.income / maxMonth) * 100}%` }} />
                <div className="h-1.5 rounded-full bg-neutral-300" style={{ width: `${(m.expenses / maxMonth) * 100}%` }} />
              </div>
              <span className="text-right tabular-nums">
                {m.income ? formatEuro(m.income) : "–"}
                {/* Auf dem Handy stehen die Ausgaben unter den Einnahmen, am PC in einer eigenen Spalte */}
                {m.expenses > 0 && <span className="block text-xs text-muted sm:hidden">−{formatEuro(m.expenses)}</span>}
              </span>
              <span className="hidden text-right tabular-nums text-muted sm:block">{m.expenses ? `−${formatEuro(m.expenses)}` : "–"}</span>
            </div>
          ))}
          <p className="pt-2 text-xs text-muted">Dunkel: Einnahmen, hell: Ausgaben.</p>
        </div>
      </Panel>
    </main>
  );
}
