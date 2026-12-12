import type { Metadata } from "next";
import { categoryLabel, formatEuro, type MatchCandidate, suggestMatches } from "@kos/core";
import Link from "next/link";
import { Panel, SecondaryButton } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { listHref, PAGE_SIZE, Pager, pageNumber } from "@/components/pager";
import { loadBankTransactions, loadCandidates } from "@/lib/bank";
import { expenseHistory, expenseTemplateFor } from "@/lib/bank-rules";
import { formatDate } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";
import { allLikeLastTime, assignManually, confirmAllSure, confirmMatch, hideSelected, importStatement, likeLastTime, setIgnored } from "./actions";
import { AssignForm, BulkHideBar, ImportForm, StateButton } from "./bank-controls";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Kontoauszug" };

const TABS = { offen: "Zu prüfen", zugeordnet: "Zugeordnet", ausgeblendet: "Ausgeblendet", alle: "Alle" } as const;
type Tab = keyof typeof TABS;
const BULK_FORM = "ausblenden";

function describe(c: MatchCandidate) {
  if (c.kind === "invoice") return `Rechnung ${c.reference} · ${c.name} · offen ${formatEuro(c.amountCents)}`;
  if (c.kind === "payment") return `Erfasste Zahlung vom ${formatDate(c.date)} auf ${c.reference} · ${formatEuro(c.amountCents)}`;
  if (c.kind === "income") return `Einnahme ${c.name}${c.reference ? ` (${c.reference})` : ""} · ${formatEuro(c.amountCents)}${c.date ? `, eingegangen ${formatDate(c.date)}` : ", noch offen"}`;
  return `Ausgabe ${c.name}${c.reference ? ` (${c.reference})` : ""} · ${formatEuro(c.amountCents)}${c.date ? `, bezahlt ${formatDate(c.date)}` : ", offen"}`;
}

export default async function Bank({ searchParams }: { searchParams: Promise<{ tab?: string; seite?: string }> }) {
  const { tab: rawTab, seite } = await searchParams;
  const tab: Tab = rawTab && rawTab in TABS ? (rawTab as Tab) : "offen";
  const { organization } = await requireOrganization();
  const [all, candidates, history] = await Promise.all([loadBankTransactions(organization.id), loadCandidates(organization.id), expenseHistory(organization.id)]);
  const linked = (r: (typeof all)[number]) => Boolean(r.payment || r.expense || r.income);
  const isOpen = (r: (typeof all)[number]) => !linked(r) && !r.tx.ignoredAt;
  const suggestions = suggestMatches(all.filter(isOpen).map((r) => r.tx), candidates);
  const sureCount = [...suggestions.values()].filter((m) => m.confidence === "sicher").length;
  // "Wie letztes Mal" nur, wenn es keinen anderen Vorschlag gibt: sonst entstünde die Ausgabe doppelt.
  const templates = new Map(all.filter(isOpen).filter((r) => !suggestions.has(r.tx.id))
    .flatMap((r) => { const l = expenseTemplateFor(r.tx, history); return l ? [[r.tx.id, l] as const] : []; }));
  const counts = {
    offen: all.filter(isOpen).length,
    zugeordnet: all.filter(linked).length,
    ausgeblendet: all.filter((r) => r.tx.ignoredAt && !linked(r)).length,
    alle: all.length,
  };
  const rows = all.filter((r) =>
    tab === "alle" ? true : tab === "offen" ? isOpen(r) : tab === "zugeordnet" ? linked(r) : !!r.tx.ignoredAt && !linked(r));
  const page = pageNumber(seite, rows.length);
  const shown = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pager = <Pager page={page} total={rows.length} noun="Umsätze" href={(n) => listHref("/buchhaltung/bank", { tab, seite: n })} />;

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6">
      <PageHeader title="Kontoauszug">
        Lies die Umsätze deines Geschäftskontos ein. Zahlungseingänge werden offenen Rechnungen oder Gutschriften zugeordnet, Abbuchungen deinen Ausgaben.
      </PageHeader>

      <Panel title="Umsätze einlesen">
        <p className="mb-3 text-sm text-neutral-600">
          Im Online-Banking die Umsätze als <strong>CSV</strong> exportieren (Sparkasse, Volksbank, DKB, ING, N26, Commerzbank und andere) oder als <strong>CAMT.053</strong> (XML).
          Bei Revolut Business den Kontoauszug im Format <strong>XML (Camt.053)</strong> herunterladen.
          Schon eingelesene Umsätze werden erkannt und nicht doppelt übernommen.
        </p>
        <ImportForm action={importStatement} />
      </Panel>

      {sureCount > 0 && (
        <Callout tone="success">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{sureCount === 1 ? "1 Umsatz passt" : `${sureCount.toLocaleString("de-DE")} Umsätze passen`} eindeutig zu einer Rechnung, Ausgabe oder Einnahme.</span>
            <StateButton action={confirmAllSure} label="Alle sicheren übernehmen" primary />
          </div>
        </Callout>
      )}

      {templates.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/25 bg-accent-soft px-4 py-3 text-sm">
          <span>{templates.size === 1 ? "1 Abbuchung lässt" : `${templates.size.toLocaleString("de-DE")} Abbuchungen lassen`} sich wie beim letzten Mal als Ausgabe erfassen.</span>
          <StateButton action={allLikeLastTime} label="Alle wie letztes Mal erfassen" primary />
        </div>
      )}

      <nav className="flex flex-wrap gap-2 text-sm">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link key={t} href={`/buchhaltung/bank?tab=${t}`}
            className={t === tab ? "chip-active" : "chip"}>
            {TABS[t]} <span className="opacity-70">{counts[t].toLocaleString("de-DE")}</span>
          </Link>
        ))}
      </nav>

      {tab === "offen" && shown.length > 1 && <BulkHideBar action={hideSelected} formId={BULK_FORM} />}
      {pager}

      {shown.length === 0 ? (
        <p className="card p-6 text-sm text-neutral-600">
          {all.length === 0 ? "Noch keine Umsätze eingelesen." : tab === "offen" ? "Alles erledigt: Jeder Umsatz ist zugeordnet oder ausgeblendet." : "Keine Umsätze in dieser Ansicht."}
        </p>
      ) : (
        <ul className="divide-y divide-neutral-100 card overflow-hidden">
          {shown.map((row) => {
            const { tx: t, payment, expense, income } = row;
            const m = suggestions.get(t.id);
            const incoming = t.amountCents > 0;
            const open = isOpen(row);
            const options = open ? candidates
              .filter((c) => (incoming
                ? (c.kind === "invoice" && c.amountCents >= t.amountCents) || ((c.kind === "payment" || c.kind === "income") && c.amountCents === t.amountCents)
                : c.kind === "expense" && c.amountCents === -t.amountCents))
              .map((c) => ({ value: `${c.kind}:${c.id}`, label: describe(c) })) : [];
            return (
              <li key={t.id} className="space-y-2 p-4 text-sm" data-testid="bank-row">
                <div className="flex items-start gap-3">
                  {tab === "offen" && open && shown.length > 1 && (
                    <input type="checkbox" name="ids" value={t.id} form={BULK_FORM} aria-label="Zum Ausblenden markieren"
                      className="mt-1 size-4 shrink-0" />
                  )}
                  <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{t.counterparty ?? (incoming ? "Eingang" : "Ausgang")}</p>
                      <p className="break-words text-neutral-600">{t.purpose || "ohne Verwendungszweck"}</p>
                      <p className="text-xs text-muted">{formatDate(t.bookingDate)}{t.counterpartyIban ? ` · ${t.counterpartyIban}` : ""}</p>
                    </div>
                    <p className={`tabular-nums font-semibold ${incoming ? "text-green-700" : ""}`}>{formatEuro(t.amountCents)}</p>
                  </div>
                </div>

                {payment && (
                  <p className="text-green-700">✓ Zahlung zu <Link href={`/rechnungen/${payment.documentId}`} className="link">Rechnung {payment.number}</Link></p>
                )}
                {expense && (
                  <p className="text-green-700">✓ <Link href={`/ausgaben/${expense.id}`} className="link">Ausgabe {expense.supplier}</Link></p>
                )}
                {income && (
                  <p className="text-green-700">✓ <Link href={`/einnahmen/${income.id}`} className="link">
                    {income.kind === "self_billing" ? `Gutschrift${income.reference ? ` ${income.reference}` : ""}` : "Einnahme"} von {income.payer}
                  </Link></p>
                )}

                {!linked(row) && t.ignoredAt && (
                  <div className="flex items-center gap-3">
                    <span className="text-muted">Ausgeblendet</span>
                    <form action={setIgnored.bind(null, t.id, false)}><SecondaryButton>Wieder einblenden</SecondaryButton></form>
                  </div>
                )}

                {open && (
                  <div className="space-y-2">
                    {m && (
                      <div className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 ${m.confidence === "sicher" ? "bg-green-50" : "bg-amber-50"}`}>
                        <div>
                          <p>
                            <span className="mr-2 rounded bg-surface px-1.5 py-0.5 text-xs">{m.confidence === "sicher" ? "Passt sicher" : "Vorschlag"}</span>
                            {describe(m.candidate)}
                          </p>
                          <p className="text-xs text-neutral-600">{m.reasons.join(" · ")}</p>
                        </div>
                        <StateButton action={confirmMatch.bind(null, t.id, m.candidate.kind, m.candidate.id)} label="Übernehmen" primary={m.confidence === "sicher"} />
                      </div>
                    )}
                    {templates.get(t.id) && (() => {
                      const l = templates.get(t.id)!;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-accent-soft px-3 py-2">
                          <div>
                            <p><span className="mr-2 rounded bg-surface px-1.5 py-0.5 text-xs">Wie letztes Mal</span>Ausgabe {l.value.supplier} · {categoryLabel(l.value.euerCategory)}</p>
                            <p className="text-xs text-neutral-600">{l.count === 1 ? "1 frühere Abbuchung" : `${l.count} frühere Abbuchungen`} {l.by === "iban" ? "an dieselbe IBAN" : "an denselben Empfänger"} so erfasst</p>
                          </div>
                          <StateButton action={likeLastTime.bind(null, t.id)} label="Übernehmen" primary />
                        </div>
                      );
                    })()}
                    <div className="flex flex-wrap items-center gap-2">
                      {options.length > 0 && <div className="min-w-60 flex-1"><AssignForm action={assignManually.bind(null, t.id)} options={options} /></div>}
                      {!incoming && <Link href={`/ausgaben/neu?bank=${t.id}`} className="btn-secondary">Als Ausgabe erfassen</Link>}
                      {incoming && <Link href={`/einnahmen/neu?bank=${t.id}`} className="btn-secondary">Als Einnahme ohne Rechnung erfassen</Link>}
                      <form action={setIgnored.bind(null, t.id, true)}><SecondaryButton>Ausblenden (privat/sonstiges)</SecondaryButton></form>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pager}
    </main>
  );
}
