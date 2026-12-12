import { buildEuerForm, categoryLabel, elsterAmount, type EuerFormEntry, formatEuro, todayLocal } from "@kos/core";
import type { Metadata } from "next";
import Link from "next/link";
import { BackLink, LinkButton, Panel } from "@/components/form";
import { loadJournal } from "@/lib/journal";
import { requireOrganization } from "@/lib/session";
import { CopyAmount } from "./copy-amount";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Anlage EÜR" };

function Line({ e, indent }: { e: EuerFormEntry; indent?: boolean }) {
  return (
    <li className={`py-2.5 ${indent ? "pl-6" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 text-sm">
          <span className="mr-2 inline-block w-16 font-semibold tabular-nums">Zeile {e.line}</span>
          <span>{e.label}</span>
          <span className="ml-2 text-xs text-muted">Kz. {e.kz}</span>
        </div>
        <CopyAmount value={elsterAmount(e.cents)} display={formatEuro(e.cents)} />
      </div>
      {e.parts.length > 0 && (
        <p className="mt-1 pl-[4.5rem] text-xs text-muted">
          {e.parts.map((p) => `${p.label}: ${formatEuro(p.cents)} (${p.count} ${p.count === 1 ? "Buchung" : "Buchungen"})`).join(" · ")}
        </p>
      )}
    </li>
  );
}

export default async function AnlageEuer({ searchParams }: { searchParams: Promise<{ jahr?: string }> }) {
  const sp = await searchParams;
  const { organization } = await requireOrganization();
  const today = todayLocal();
  const currentYear = Number(today.slice(0, 4));
  // Standard: das Jahr, für das gerade die Erklärung ansteht (im Gründungsjahr das laufende)
  const startYear = organization.businessStartedOn ? Number(organization.businessStartedOn.slice(0, 4)) : 0;
  const year = /^\d{4}$/.test(sp.jahr ?? "") ? Number(sp.jahr) : Math.max(currentYear - 1, Math.min(startYear, currentYear));
  const journal = await loadJournal(organization.id, year);
  const form = buildEuerForm(
    journal.map((r) => ({
      direction: r.direction, euerCategory: r.euerCategory, netCents: r.netCents, vatCents: r.vatCents,
      text: [r.supplier, r.description].filter(Boolean).join(" "),
    })),
    organization.taxMode, year, categoryLabel,
  );
  const ku = organization.taxMode === "kleinunternehmer";

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <BackLink href={`/buchhaltung?jahr=${year}`}>Buchhaltung</BackLink>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Anlage EÜR {year}</h1>
        <div className="flex gap-2">
          <LinkButton href={`/buchhaltung/euer?jahr=${year - 1}`}>← {year - 1}</LinkButton>
          {year < currentYear && <LinkButton href={`/buchhaltung/euer?jahr=${year + 1}`}>{year + 1} →</LinkButton>}
        </div>
      </div>
      <p className="text-sm text-neutral-600">
        Öffne in Mein ELSTER die Anlage EÜR {year} und übertrage die Beträge in die Zeilen unten; tippe auf einen Betrag, um ihn zu kopieren.
        Zeilen, die hier fehlen, lässt du leer. Summen und Gewinn rechnet ELSTER selbst, vergleiche sie am Ende mit den Werten unten.
      </p>
      {form.exact ? (
        <p className="text-xs text-muted">
          Zeilennummern nach dem Vordruck {form.formYear}. Stimmt eine Nummer nicht mit ELSTER überein, gilt die Bezeichnung.
        </p>
      ) : (
        <Callout tone="warning">
          Für {year} sind die Zeilen noch nicht hinterlegt. Gezeigt werden die des Vordrucks {form.formYear}; die Nummern können abweichen,
          richte dich nach der Bezeichnung.
        </Callout>
      )}
      {year === currentYear && (
        <Callout tone="neutral">Das Jahr läuft noch. Die Beträge ändern sich bis zum 31.12.{year}.</Callout>
      )}
      <p className="text-sm text-neutral-600">
        Vorher alles gebucht? Der <Link href="/buchhaltung/monatsabschluss" className="link">Monatsabschluss</Link> zeigt offene Belege und Kontobewegungen.
      </p>

      <Panel title="Oben im Formular">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Steuernummer: {organization.taxNumber ?? <span className="text-amber-700">noch keine eingetragen (Firmendaten)</span>}</li>
          <li>Art des Betriebs: deine Tätigkeit in wenigen Worten</li>
          <li>Rechtsform: Einzelunternehmen; Einkunftsart: Gewerbebetrieb</li>
        </ul>
      </Panel>

      <Panel title="Betriebseinnahmen">
        <ul className="divide-y divide-neutral-100">
          {form.income.map((e) => <Line key={e.kz} e={e} indent={e.label.startsWith("davon")} />)}
        </ul>
        {ku && (
          <p className="mt-2 text-xs text-muted">
            Als Kleinunternehmer gehören alle Einnahmen in Zeile {form.income[0]!.line}. „davon“ sind Einnahmen, die kein Umsatz sind (z. B. Schadensersatz).
            Die Zeilen zur Umsatzsteuer bleiben leer.
          </p>
        )}
      </Panel>

      <Panel title="Betriebsausgaben">
        {form.expenses.length === 0 ? (
          <p className="text-sm text-neutral-600">Keine Ausgaben in {year} gebucht.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {form.expenses.map((e) => <Line key={e.kz} e={e} />)}
          </ul>
        )}
      </Panel>

      <Panel title="Zur Kontrolle">
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-sm">
          <dt>Zeile {form.sumIncome.line}: {form.sumIncome.label}</dt><dd className="text-right tabular-nums">{formatEuro(form.sumIncome.cents)}</dd>
          <dt>Zeile {form.sumExpenses.line}: {form.sumExpenses.label}</dt><dd className="text-right tabular-nums">{formatEuro(form.sumExpenses.cents)}</dd>
          <dt className="font-semibold">{form.profit < 0 ? "Verlust" : "Gewinn"}</dt>
          <dd className={`text-right font-semibold tabular-nums ${form.profit < 0 ? "text-red-700" : ""}`}>{formatEuro(form.profit)}</dd>
        </dl>
        <p className="mt-2 text-xs text-muted">Der Gewinn gehört außerdem in die Anlage G (Einkünfte aus Gewerbebetrieb) deiner Einkommensteuererklärung.</p>
      </Panel>

      <Panel title="Was die App nicht kennt">
        <p className="mb-2 text-sm text-neutral-600">Prüfe, ob davon etwas für dich gilt. Es gehört in eigene Zeilen der Anlage EÜR.</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Anschaffungen über 800 € netto (z. B. Laptop): werden über mehrere Jahre abgeschrieben, nicht auf einmal als Ausgabe.</li>
          <li>Pauschalen für Verpflegung bei Fahrten, auf denen du länger als 8 Stunden unterwegs warst.</li>
          <li>Fahrten mit deinem privaten Auto für das Gewerbe (Kilometerpauschale).</li>
          <li>Arbeiten von zu Hause (Tagespauschale) und ein häusliches Arbeitszimmer.</li>
        </ul>
      </Panel>
    </main>
  );
}
