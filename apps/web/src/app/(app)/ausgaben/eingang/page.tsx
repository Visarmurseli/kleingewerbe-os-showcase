import { formatEuro, todayLocal } from "@kos/core";
import { and, desc, eq, inArray, sql } from "@kos/db";
import { files, inboxItems, mailboxSettings } from "@kos/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Flash } from "@/components/flash";
import { SecondaryButton } from "@/components/form";
import { IconChevronLeft } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { db } from "@/lib/db";
import { expenseJobOptions } from "@/lib/expense-jobs";
import { formatDate } from "@/lib/invoices";
import { fetchMailboxIfDue, type InboxEInvoice } from "@/lib/mailbox";
import { requireOrganization } from "@/lib/session";
import { ago, dateTime } from "@/lib/text";
import { FetchNowButton } from "../../einstellungen/belege-postfach/mailbox-form";
import { fetchNow } from "../../einstellungen/belege-postfach/actions";
import { createExpense } from "../actions";
import { ExpenseForm, type KnownSupplier } from "../expense-form";
import { inboxValues } from "../inbox-values";
import { setInboxStatus } from "./actions";
import { InboxKeys } from "./inbox-keys";

export const metadata: Metadata = { title: "Belegeingang" };

const TABS = { neu: ["new", "Neu"], erledigt: ["done", "Erfasst"], verworfen: ["dismissed", "Verworfen"] } as const;
type Tab = keyof typeof TABS;

/**
 * Belegeingang wie ein Mailprogramm (Konzept v3, D2): links die Mails, rechts der gewählte Beleg mit den erkannten Feldern.
 * Am PC: Enter übernimmt, Entf verwirft, ↑ ↓ wechseln. Auf dem iPhone erst die Liste, nach dem Tippen der Beleg.
 */
export default async function Belegeingang({ searchParams }: { searchParams: Promise<{ tab?: string; id?: string; erfasst?: string; verworfen?: string }> }) {
  const { organization } = await requireOrganization();
  const sp = await searchParams;
  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "neu";
  // Neue Mails im Hintergrund holen; sie erscheinen beim nächsten Laden.
  after(() => fetchMailboxIfDue(organization.id));

  const [[settings], items] = await Promise.all([
    db.select().from(mailboxSettings).where(eq(mailboxSettings.organizationId, organization.id)),
    db.select().from(inboxItems).where(and(eq(inboxItems.organizationId, organization.id), eq(inboxItems.status, TABS[tab][0])))
      .orderBy(desc(inboxItems.receivedAt)).limit(100),
  ]);
  const attachments = items.length
    ? await db.select({ id: files.id, name: files.name, mimeType: files.mimeType, sizeBytes: files.sizeBytes, inboxItemId: files.inboxItemId })
      .from(files).where(and(eq(files.organizationId, organization.id), inArray(files.inboxItemId, items.map((i) => i.id))))
    : [];
  // Gewählt per ?id=, sonst der erste (am PC steht er gleich rechts)
  const chosen = items.find((i) => i.id === sp.id);
  const sel = chosen ?? items[0];
  const at = sel ? items.indexOf(sel) : -1;
  const qs = (id?: string) => {
    const p = new URLSearchParams();
    if (tab !== "neu") p.set("tab", tab);
    if (id) p.set("id", id);
    const s = p.toString();
    return s ? `/ausgaben/eingang?${s}` : "/ausgaben/eingang";
  };
  const today = todayLocal();
  const [known, jobOptions] = sel?.status === "new"
    ? await Promise.all([
        db.execute<KnownSupplier>(sql`
          select distinct on (lower(supplier)) supplier as name, euer_category as category
          from expenses where organization_id = ${organization.id} and cancelled_at is null
          order by lower(supplier), created_at desc
          limit 300`),
        expenseJobOptions(organization.id),
      ])
    : [[], []];
  const selFiles = sel ? attachments.filter((a) => a.inboxItemId === sel.id) : [];
  const e = sel?.einvoice as InboxEInvoice | null | undefined;
  const images = selFiles.filter((f) => f.mimeType.startsWith("image/") && !/hei[cf]/i.test(f.mimeType));

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      {sp.erfasst && <Flash param="erfasst">Ausgabe erfasst</Flash>}
      {sp.verworfen && <Flash param="verworfen">Verworfen. Unter „Verworfen“ holst du ihn zurück.</Flash>}
      <PageHeader title="Belegeingang">Mails mit Belegen aus deinem Postfach. Mach aus jedem eine Ausgabe oder verwirf ihn, wenn es kein Beleg ist.</PageHeader>

      {!settings ? (
        <p className={`text-sm text-neutral-600 ${chosen ? "max-lg:hidden" : ""}`}>
          Noch kein Postfach verbunden. Unter <Link href="/einstellungen/belege-postfach" className="link">Einstellungen → Belege-Postfach</Link> trägst du es ein.
        </p>
      ) : (
        <div className={`flex flex-wrap items-start justify-between gap-3 text-sm text-neutral-600 ${chosen ? "max-lg:hidden" : ""}`}>
          <p>
            {settings.lastError
              ? <span className="text-red-700">{settings.lastError} <Link href="/einstellungen/belege-postfach" className="link">Einstellungen</Link></span>
              : settings.lastCheckedAt ? <>Zuletzt abgerufen {ago(settings.lastCheckedAt)} ({dateTime(settings.lastCheckedAt)}).</> : "Noch nicht abgerufen."}
            {!settings.enabled && " Der Abruf ist ausgeschaltet."}
          </p>
          {settings.enabled && <FetchNowButton action={fetchNow} />}
        </div>
      )}

      <nav aria-label="Belege filtern" className={`flex flex-wrap gap-2 ${chosen ? "max-lg:hidden" : ""}`}>
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link key={t} href={t === "neu" ? "/ausgaben/eingang" : `/ausgaben/eingang?tab=${t}`} className={t === tab ? "chip-active" : "chip"}
            aria-current={t === tab ? "page" : undefined}>{TABS[t][1]}</Link>
        ))}
      </nav>

      {!sel ? (
        <EmptyState title={tab === "neu" ? "Keine neuen Belege" : "Nichts hier"}>
          {tab === "neu" ? "Sobald eine Mail mit Beleg ankommt, steht sie hier." : undefined}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <ul aria-label="Belege" className={`card divide-y divide-neutral-100 overflow-hidden lg:sticky lg:top-6 ${chosen ? "max-lg:hidden" : ""}`}>
            {items.map((i) => {
              const ie = i.einvoice as InboxEInvoice | null;
              const n = attachments.filter((a) => a.inboxItemId === i.id).length;
              const current = i.id === sel.id;
              return (
                <li key={i.id} data-testid="inbox-item">
                  <Link href={qs(i.id)} aria-current={current ? "true" : undefined} scroll={false}
                    className="block px-4 py-3 text-sm transition-colors hover:bg-neutral-50 lg:aria-[current=true]:bg-neutral-50 lg:aria-[current=true]:shadow-[inset_3px_0_0_var(--color-fg)]">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate font-medium">{i.fromName || i.fromAddress || "Unbekannt"}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted">{formatDate(i.receivedAt.toISOString().slice(0, 10))}</span>
                    </span>
                    <span className="mt-0.5 flex items-baseline justify-between gap-2 text-[13px] text-neutral-600">
                      <span className="min-w-0 truncate">{i.subject || "ohne Betreff"}</span>
                      <span className="shrink-0 tabular-nums">
                        {ie?.grossCents != null ? formatEuro(ie.grossCents) : n ? (n === 1 ? "1 Anhang" : `${n} Anhänge`) : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <section aria-label="Beleg" className={`card min-w-0 p-5 ${chosen ? "" : "max-lg:hidden"}`}>
            <Link href={qs()} className="-mt-1 mb-3 inline-flex items-center gap-0.5 text-sm font-medium lg:hidden">
              <IconChevronLeft width={18} height={18} className="-ml-1" /> Alle Belege
            </Link>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="min-w-0 text-[1.0625rem] font-semibold">{sel.subject || "ohne Betreff"}</h2>
              <p className="text-xs text-muted">{dateTime(sel.receivedAt)}</p>
            </div>
            <p className="mt-0.5 text-sm text-neutral-600">{sel.fromName ? `${sel.fromName} ` : ""}{sel.fromAddress ? `<${sel.fromAddress}>` : ""}</p>
            {e && (
              <p className="mt-3 rounded-md bg-green-50 px-3 py-1.5 text-sm text-green-900">
                <span className="mr-2 rounded bg-surface px-1.5 py-0.5 text-xs">E-Rechnung</span>
                {[e.supplier, e.number && `Nr. ${e.number}`, e.issueDate && formatDate(e.issueDate), e.grossCents != null && formatEuro(e.grossCents)].filter(Boolean).join(" · ")}
              </p>
            )}
            {/* Ab 1280 px Foto links neben den Feldern, damit der ganze Beleg ohne Scrollen zu sehen ist */}
            <div className={`mt-4 ${images.length ? "xl:grid xl:grid-cols-[15rem_minmax(0,1fr)] xl:items-start xl:gap-6" : ""}`}>
              {selFiles.length > 0 && (
                <div className="space-y-2 xl:sticky xl:top-6">
                  {images.map((f) => (
                    <a key={f.id} href={`/belege/${f.id}`} target="_blank" rel="noreferrer" className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/belege/${f.id}`} alt={`Anhang ${f.name}`} className="max-h-[50vh] w-full rounded-lg bg-neutral-100 object-contain xl:max-h-[70vh]" />
                    </a>
                  ))}
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {selFiles.map((f) => <li key={f.id}><a href={`/belege/${f.id}`} target="_blank" rel="noreferrer" className="link">{f.name}</a></li>)}
                  </ul>
                </div>
              )}
              {sel.status === "new" ? (
                <div className={`min-w-0 ${images.length ? "mt-5 border-t border-neutral-100 pt-5 xl:mt-0 xl:border-0 xl:pt-0" : "mt-5"}`} data-beleg-form>
                  <ExpenseForm key={sel.id} action={createExpense} taxMode={organization.taxMode} today={today} submitLabel="Als Ausgabe erfassen" hasReceipt
                    suppliers={[...known]} values={inboxValues(sel, today)} jobs={jobOptions}
                    recognize={sel.einvoice ? undefined : { inboxItemId: sel.id }}
                    secondary={<SecondaryButton form="verwerfen">Verwerfen</SecondaryButton>} />
                  <form id="verwerfen" action={setInboxStatus.bind(null, sel.id, "dismissed")} />
                  <p className="mt-4 hidden text-xs text-muted lg:block">Enter übernimmt · Entf verwirft · ↑ ↓ wechselt den Beleg</p>
                </div>
              ) : (
                <div className="mt-5 flex flex-wrap gap-2 xl:mt-0">
                  {sel.status === "dismissed" && <form action={setInboxStatus.bind(null, sel.id, "new")}><SecondaryButton>Zurückholen</SecondaryButton></form>}
                  {sel.status === "done" && sel.expenseId && <Link href={`/ausgaben/${sel.expenseId}`} className="btn-secondary">Zur Ausgabe</Link>}
                </div>
              )}
            </div>
            <InboxKeys prev={at > 0 ? qs(items[at - 1]!.id) : null} next={at < items.length - 1 ? qs(items[at + 1]!.id) : null} />
          </section>
        </div>
      )}
    </main>
  );
}
