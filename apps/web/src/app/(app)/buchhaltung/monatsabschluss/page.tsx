import { addMonths, formatEuro, isMonth, monthOf, monthTitle, todayLocal } from "@kos/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Flash } from "@/components/flash";
import { BackLink, LinkButton } from "@/components/form";
import { IconCheck } from "@/components/icons";
import { Callout } from "@/components/states";
import { Steps } from "@/components/steps";
import { SubmitButton } from "@/components/submit-button";
import { reserveNote } from "@/components/tax-reserve";
import { formatDate } from "@/lib/format-date";
import { CLOSE_STEPS, type CloseCheck, loadMonthClose, monthBankSuggestions, monthSummary, openMonths } from "@/lib/month-close";
import { requireOrganization } from "@/lib/session";
import { dateTime, plural } from "@/lib/text";
import { closeMonth, confirmMonthSuggestions, reopenMonth } from "./actions";

export const metadata: Metadata = { title: "Monatsabschluss" };

const LAST = CLOSE_STEPS.length - 1;

/**
 * Monatsabschluss als geführte Schrittfolge (Konzept v3, D4): Belege, Kontoumsätze, Unbezahltes, Abzurechnendes,
 * Rücklage. Jeder Schritt zeigt nur, was offen ist, mit einer Aktion je Zeile; leere Schritte sind abgehakt.
 */
export default async function MonthClosePage({ searchParams }: {
  searchParams: Promise<{ monat?: string; schritt?: string; zugeordnet?: string; abgeschlossen?: string }>;
}) {
  const { organization } = await requireOrganization();
  const today = todayLocal();
  const current = monthOf(today);
  const pending = await openMonths(organization, today);
  const sp = await searchParams;
  const month = isMonth(sp.monat) && sp.monat < current ? sp.monat : (pending[0] ?? addMonths(current, -1));
  const mc = await loadMonthClose(organization, month);
  const byKey = new Map(mc.checks.map((c) => [c.key, c]));
  const stepChecks = CLOSE_STEPS.map((st) => st.checks.map((k) => byKey.get(k)!).filter(Boolean));
  const empty = stepChecks.map((cs, i) => i < LAST && cs.every((c) => c.count === 0));
  // Ohne Angabe: der erste Schritt, in dem etwas offen ist (sonst gleich die Zusammenfassung)
  const asked = Number(sp.schritt);
  const step = asked >= 1 && asked <= CLOSE_STEPS.length ? asked - 1 : Math.max(0, empty.findIndex((e, i) => !e || i === LAST));
  const href = (i: number, m = month) => `/buchhaltung/monatsabschluss?monat=${m}&schritt=${i + 1}`;
  const [suggestions, summary] = await Promise.all([
    step === 1 ? monthBankSuggestions(organization.id, mc.from, mc.to) : [],
    step === LAST ? monthSummary(organization, month) : null,
  ]);
  const bankBehind = mc.latestBankDate !== null && mc.latestBankDate < mc.to;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      {sp.zugeordnet && <Flash param="zugeordnet">{plural(Number(sp.zugeordnet) || 0, "Umsatz", "Umsätze")} zugeordnet</Flash>}
      {sp.abgeschlossen && <Flash param="abgeschlossen">{monthTitle(month)} ist abgeschlossen</Flash>}
      <BackLink href="/buchhaltung">Buchhaltung</BackLink>
      <div>
        <h1 className="page-title">Monatsabschluss {monthTitle(month)}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Fünf kurze Schritte, dann musst du am Jahresende keine Belege suchen. Abschließen sperrt nichts, es hält nur fest, dass du den Monat durchgesehen hast.
        </p>
        <nav aria-label="Monat wählen" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Link href={href(step, addMonths(month, -1))} className="link">← {monthTitle(addMonths(month, -1))}</Link>
          {addMonths(month, 1) < current && <Link href={href(step, addMonths(month, 1))} className="link">{monthTitle(addMonths(month, 1))} →</Link>}
          {pending.length > 0 && !(pending.length === 1 && pending[0] === month) && (
            <span className="text-neutral-600">Noch offen: {pending.map((m, i) => (
              <span key={m}>{i > 0 && ", "}<Link href={`/buchhaltung/monatsabschluss?monat=${m}`} className="link">{monthTitle(m)}</Link></span>
            ))}</span>
          )}
        </nav>
      </div>

      {mc.closing && (
        <Callout tone="success" role="status">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-medium">Abgeschlossen am {dateTime(mc.closing.closedAt)}</p>
            <form action={reopenMonth.bind(null, month)}><SubmitButton>Wieder öffnen</SubmitButton></form>
          </div>
        </Callout>
      )}

      <Steps titles={CLOSE_STEPS.map((s) => s.title)} current={step} hrefs={CLOSE_STEPS.map((_, i) => href(i))}
        done={CLOSE_STEPS.map((_, i) => (i === LAST ? Boolean(mc.closing) : empty[i]!))} />

      {step === 1 && (bankBehind || mc.latestBankDate === null) && (
        <Callout tone="warning">
          {mc.latestBankDate === null
            ? <>Noch kein Kontoauszug eingelesen. Hast du ein Geschäftskonto, lies die Umsätze unter <Link href="/buchhaltung/bank" className="link">Kontoauszug</Link> ein, dann prüft die App auch die Zuordnung.</>
            : <>Der neueste eingelesene Kontoumsatz ist vom {formatDate(mc.latestBankDate)}. Lies den Kontoauszug bis Monatsende unter <Link href="/buchhaltung/bank" className="link">Kontoauszug</Link> ein.</>}
        </Callout>
      )}

      {step === 1 && suggestions.length > 0 && (
        <section aria-label="Vorschläge" className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">{plural(suggestions.length, "Vorschlag", "Vorschläge")} mit passendem Betrag und Namen</h2>
              <p className="text-sm text-neutral-600">Ein Klick ordnet alle zu, den Rest erledigst du einzeln.</p>
            </div>
            <form action={confirmMonthSuggestions.bind(null, month)}>
              <SubmitButton variant="primary">{suggestions.length === 1 ? "Vorschlag übernehmen" : `${suggestions.length} Vorschläge übernehmen`}</SubmitButton>
            </form>
          </div>
          <ul className="mt-3 divide-y divide-neutral-100 text-sm">
            {suggestions.slice(0, 8).map((s) => (
              <li key={s.tx.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                <span className="min-w-0">
                  <span className="text-muted tabular-nums">{formatDate(s.tx.bookingDate)}</span> {s.tx.counterparty || s.tx.purpose || "Umsatz"}
                  <span className="text-neutral-600"> → {[s.candidate.reference, s.candidate.name].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="tabular-nums">{formatEuro(s.tx.amountCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step < LAST && (
        stepChecks[step]!.every((c) => c.count === 0) ? (
          <p className="card flex items-center gap-3 p-5 text-sm">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-green-100 text-green-700"><IconCheck width={18} height={18} strokeWidth={2.2} /></span>
            {CLOSE_STEPS[step]!.empty}
          </p>
        ) : (
          stepChecks[step]!.filter((c) => c.count > 0).map((c) => {
            // Was oben als Vorschlag steht, nicht noch einmal einzeln zeigen
            if (c.key !== "bank" || suggestions.length === 0) return <OpenCheck key={c.key} c={c} />;
            const hide = new Set(suggestions.map((x) => x.tx.id));
            const rest = c.count - suggestions.length;
            if (rest <= 0) return null;
            return <OpenCheck key={c.key} c={{ ...c, count: rest, items: c.items.filter((i) => !hide.has(i.id)),
              title: `${plural(rest, "weiterer Kontoumsatz", "weitere Kontoumsätze")} ohne Vorschlag` }} />;
          })
        )
      )}

      {step === LAST && summary && (
        <section aria-label="Zusammenfassung" className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Einnahmen", cents: summary.income },
              { label: "Ausgaben", cents: summary.expenses },
              { label: "Gewinn", cents: summary.profit },
              { label: "Rücklage dazu", cents: summary.reserveMonthCents },
            ].map((k) => (
              <div key={k.label} className="card p-4">
                <dt className="text-xs text-muted">{k.label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{formatEuro(k.cents)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-neutral-600">
            Rücklage für {month.slice(0, 4)} bis Ende {monthTitle(month)}: <span className="font-medium text-fg tabular-nums">{formatEuro(summary.reserve.totalCents)}</span>.{" "}
            {reserveNote(summary.reserve, summary.yearProfit)} <Link href="/buchhaltung" className="link">Mehr dazu</Link>
          </p>
          {mc.open > 0 && (
            <p className="text-sm text-neutral-600">
              Noch offen: {CLOSE_STEPS.slice(0, LAST).map((st, i) => ({ st, i, n: stepChecks[i]!.filter((c) => !c.soft).reduce((s, c) => s + c.count, 0) }))
                .filter((x) => x.n > 0).map((x, j) => (
                  <span key={x.st.title}>{j > 0 && ", "}<Link href={href(x.i)} className="link">{x.st.title} ({x.n})</Link></span>
                ))}. Was offen ist, wird beim Abschluss festgehalten.
            </p>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-neutral-200 pt-4">
        {step > 0 && <LinkButton href={href(step - 1)}>Zurück</LinkButton>}
        {step < LAST ? (
          <LinkButton href={href(step + 1)} primary>Weiter</LinkButton>
        ) : !mc.closing && (
          <form action={closeMonth.bind(null, month)}>
            <SubmitButton variant="primary">{mc.open === 0 ? `${monthTitle(month)} abschließen` : "Trotzdem abschließen"}</SubmitButton>
          </form>
        )}
      </div>
    </main>
  );
}

function OpenCheck({ c }: { c: CloseCheck }) {
  return (
    <section aria-label={c.title} className="card overflow-hidden">
      <h2 className="px-4 pt-4 text-sm sm:px-5">
        <span className="font-semibold">{c.title}</span> <span className="text-neutral-600">· {c.hint}</span>
      </h2>
      <ul className="mt-2 divide-y divide-neutral-100 text-sm">
        {c.items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
            <span className="w-20 shrink-0 text-muted tabular-nums">{formatDate(i.date)}</span>
            <span className="min-w-0 flex-1 truncate">{i.title}</span>
            {i.cents !== undefined && <span className="shrink-0 tabular-nums text-neutral-700 max-sm:hidden">{formatEuro(i.cents)}</span>}
            <Link href={i.href} className="link shrink-0 font-medium">{c.action}</Link>
          </li>
        ))}
      </ul>
      {c.count > c.items.length && <p className="px-4 pb-3 pt-1 text-sm sm:px-5"><Link href={c.href} className="link text-neutral-600">und {c.count - c.items.length} weitere</Link></p>}
      {c.count <= c.items.length && <div className="h-1.5" />}
    </section>
  );
}
