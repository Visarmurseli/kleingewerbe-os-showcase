import { formatEuro, KLEINUNTERNEHMER_GRENZE_VORJAHR, type TaxDeadline as TaxDeadlineType, todayLocal, utcToLocal } from "@kos/core";
import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import type { ReactNode } from "react";
import { Eingang } from "@/components/eingang";
import { IconAlert, IconArrowRight, IconNavigate } from "@/components/icons";
import { NavigateLink } from "@/components/navigate";
import { SetupRow } from "@/components/setup-row";
import { backupStatus } from "@/lib/backup";
import { type Cockpit, loadCockpit } from "@/lib/cockpit";
import { loadDeadlines } from "@/lib/deadlines";
import { buildTasks, hiddenTaskKeys, hiddenTasks, snoozeDates, visible } from "@/lib/eingang";
import { formatDate } from "@/lib/invoices";
import { fetchMailboxIfDue, inboxCount } from "@/lib/mailbox";
import { openMonths } from "@/lib/month-close";
import { createDueRecurringDrafts } from "@/lib/recurring";
import { requireOrganization } from "@/lib/session";
import { daysUntil, upcomingTaxDeadlines } from "@/lib/tax-calendar";
import { dayLabel, plural, route } from "@/lib/text";
import { RefreshOnFocus } from "@/components/refresh-on-focus";

export const metadata: Metadata = { title: "Start" };

const dayFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export default async function Start() {
  const { user, organization } = await requireOrganization();
  const today = todayLocal();
  const now = new Date();
  after(() => fetchMailboxIfDue(organization.id));
  // Fällige Abo-Rechnungen als Entwurf anlegen, damit sie im Eingang bei den Entwürfen mitzählen
  await createDueRecurringDrafts(organization, user.id, today);
  const [c, backup, months, inbox, deadlines, hidden] = await Promise.all([
    loadCockpit(organization, { today, now, twoFactorEnabled: Boolean(user.twoFactorEnabled) }),
    backupStatus(),
    openMonths(organization, today),
    inboxCount(organization.id),
    loadDeadlines(organization.id, today),
    hiddenTaskKeys(organization.id, today),
  ]);
  const all = buildTasks({ today, backup, deadlines, overdue: c.overdue, pastWithoutJob: c.pastWithoutJob, inbox, months, cockpit: c });
  const tasks = visible(all, hidden);
  const overdueCount = tasks.filter((t) => t.group === "overdue").length;
  const firstName = (user.name ?? "").trim().split(/\s+/)[0] || "";
  const hour = Number(utcToLocal(now).time.slice(0, 2));
  const greeting = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  const next = c.upcoming.find((a) => a.status === "planned" && a.endsAt > now);
  const nextDate = next && utcToLocal(next.startsAt);
  const taxNext = upcomingTaxDeadlines(organization, today)[0];
  const deadlineNext = deadlines.find((d) => d.days >= 0);
  const empty = deadlineNext
    ? `Nächste Frist: ${deadlineNext.title} am ${formatDate(deadlineNext.actionOn)}`
    : taxNext ? `Nächste Steuerfrist: ${taxNext.title} am ${formatDate(taxNext.date)}` : undefined;

  return (
    <main className="mx-auto max-w-[1152px] space-y-6 p-4 sm:p-6">
      <RefreshOnFocus />
      <header>
        <p className="eyebrow text-muted">{dayFmt.format(new Date(today))}</p>
        <h1 className="mt-1 text-[1.75rem] font-bold leading-tight tracking-tight sm:text-[2.125rem]">{firstName ? `${greeting}, ${firstName}` : greeting}</h1>
        <p className="mt-1 text-[15px] text-muted">
          {tasks.length === 0 ? "Alles erledigt" : plural(tasks.length, "Aufgabe", "Aufgaben")}
          {overdueCount > 0 && <>, <span className="font-medium text-danger">{overdueCount} überfällig</span></>}
          {c.open.count > 0 && <> · {formatEuro(c.open.sum)} offen</>}
          {nextDate && <span className="max-sm:hidden"> · nächster Termin {nextDate.date === today ? nextDate.time : `${dayLabel(nextDate.date, today).toLowerCase()} ${nextDate.time}`}</span>}
        </p>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {next && nextDate && <NextUp a={next} when={nextDate.date === today ? nextDate.time : `${dayLabel(nextDate.date, today).toLowerCase()} ${nextDate.time}`} now={now} />}
          <SetupRow steps={c.setup} />
          <Eingang tasks={tasks} hidden={hiddenTasks(all, hidden)} dates={snoozeDates(today)} empty={empty} />
        </div>
        <div className="space-y-4">
          <Upcoming c={c} today={today} now={now} />
          <Money c={c} started={Boolean(organization.businessStartedOn)} />
          {taxNext && <TaxDeadline d={taxNext} today={today} />}
        </div>
      </div>
    </main>
  );
}

/** Am iPhone und Tablet: der nächste Termin mit Navi-Knopf */
function NextUp({ a, when, now }: { a: Cockpit["upcoming"][number]; when: string; now: Date }) {
  const minutes = Math.round((a.startsAt.getTime() - now.getTime()) / 60_000);
  const soon = minutes > 0 && minutes < 12 * 60 ? `in ${minutes >= 60 ? `${Math.floor(minutes / 60)} Std. ` : ""}${minutes % 60} Min.` : minutes <= 0 ? "läuft gerade" : null;
  return (
    <section aria-labelledby="als-naechstes" className="card p-4 lg:hidden">
      <div className="flex items-center justify-between gap-2">
        <h2 id="als-naechstes" className="eyebrow text-muted">Als Nächstes · {when}</h2>
        {soon && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700">{soon}</span>}
      </div>
      <p className="mt-1 text-[17px] font-semibold leading-snug">
        <Link href={`/termine/${a.id}`}>{a.title}</Link>
      </p>
      {(a.customer || a.location || a.toLocation) && (
        <p className="text-[13px] text-muted">{[a.customer, route(a.location, a.toLocation)].filter(Boolean).join(" · ")}</p>
      )}
      {a.location && (
        <NavigateLink address={a.location} className="btn-primary mt-3 w-full justify-center">
          <IconNavigate width={18} height={18} /> Navigation starten
        </NavigateLink>
      )}
    </section>
  );
}

function Upcoming({ c, today, now }: { c: Cockpit; today: string; now: Date }) {
  const byDay = new Map<string, Cockpit["upcoming"]>();
  for (const a of c.upcoming) {
    const d = utcToLocal(a.startsAt).date;
    byDay.set(d, [...(byDay.get(d) ?? []), a]);
  }
  const next = c.upcoming.find((a) => a.status === "planned" && a.endsAt > now);
  return (
    <section aria-labelledby="termine" className="card hidden px-5 pb-5 pt-4 lg:block">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="termine" className="text-[1.0625rem] font-semibold">Termine</h2>
        <Link href="/termine" className="link text-[13px]">Planen</Link>
      </div>
      {byDay.size === 0 ? (
        <p className="mt-2 text-sm text-muted">Keine Termine in den nächsten 7 Tagen. <Link href="/termine/neu" className="link">Termin anlegen</Link></p>
      ) : (
        <div className="mt-2 space-y-3">
          {[...byDay.entries()].slice(0, 3).map(([date, list]) => (
            <div key={date}>
              <h3 className="eyebrow text-muted">{dayLabel(date, today)}</h3>
              <ul className="mt-1.5 space-y-1">
                {list.map((a) => {
                  const isNext = a.id === next?.id;
                  const done = a.status === "done";
                  return (
                    <li key={a.id}>
                      <Link href={`/termine/${a.id}`} className="-mx-2 flex gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-neutral-50">
                        <span className={`w-11 shrink-0 font-medium tabular-nums ${isNext ? "text-fg" : "text-muted"}`}>{utcToLocal(a.startsAt).time}</span>
                        <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${isNext ? "bg-accent" : "border-[1.5px] border-neutral-500"}`} />
                        <span className="min-w-0">
                          <span className={`block truncate font-medium ${done ? "text-muted line-through" : ""}`}>{a.title}</span>
                          {(a.customer || a.location || a.toLocation) && (
                            <span className="block truncate text-[13px] text-muted">{[a.customer, route(a.location, a.toLocation)].filter(Boolean).join(" · ")}</span>
                          )}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {byDay.has(today) && (
            <Link href="/heute" className="link inline-flex items-center gap-1 text-[13px]">Heute unterwegs <IconArrowRight width={14} height={14} /></Link>
          )}
        </div>
      )}
    </section>
  );
}

function Money({ c, started }: { c: Cockpit; started: boolean }) {
  const row = (label: string, sub: ReactNode, value: ReactNode, href: string) => (
    <Link href={href} className="group flex items-start justify-between gap-3 py-2.5">
      <span className="min-w-0">
        <span className="block text-sm group-hover:underline">{label}</span>
        <span className="block text-[13px] text-muted">{sub}</span>
      </span>
      <span className="shrink-0 text-[17px] font-semibold tabular-nums">{value}</span>
    </Link>
  );
  const r = c.reserve;
  const reserveSub = c.euer.profit <= 0 ? "bisher kein Gewinn" : r.belowBasicAllowance ? "unter dem Grundfreibetrag" : `etwa ${Math.round(r.share * 100)} % vom Gewinn`;
  return (
    <section aria-labelledby="geld" className="card px-5 pb-5 pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="geld" className="text-[1.0625rem] font-semibold">Geld {c.year}</h2>
        <Link href="/buchhaltung" className="link text-[13px]">Buchhaltung</Link>
      </div>
      <div className="mt-1 divide-y divide-line">
        {row("Offen",
          c.open.count === 0 ? "keine offenen Rechnungen" : <>{plural(c.open.count, "Rechnung", "Rechnungen")}{c.overdueSum > 0 && <>, <span className="text-danger">{formatEuro(c.overdueSum)} überfällig</span></>}</>,
          formatEuro(c.open.sum), "/rechnungen")}
        {row("Gewinn", "Einnahmen minus Ausgaben",
          <span className={c.euer.profit < 0 ? "text-danger" : ""}>{formatEuro(c.euer.profit)}</span>, "/buchhaltung")}
        {row("Rücklage", reserveSub, formatEuro(r.totalCents), "/buchhaltung#ruecklage")}
      </div>
      {c.ku && <SmallBusinessLimit c={c} started={started} />}
    </section>
  );
}

function SmallBusinessLimit({ c, started }: { c: Cockpit; started: boolean }) {
  const ku = c.ku!;
  const share = Math.min(1, ku.shareOfNextYearLimit);
  const bar = !ku.eligible || (ku.foundingYear && ku.shareOfCurrentLimit > 1) ? "bg-danger" : ku.shareOfNextYearLimit >= 0.8 ? "bg-warning" : "bg-accent";
  return (
    <div className="mt-1 border-t border-line pt-3">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span>Kleinunternehmergrenze</span>
        <span className="font-medium tabular-nums">{Math.round(ku.shareOfNextYearLimit * 100)} %</span>
      </p>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-label={`Anteil an ${formatEuro(KLEINUNTERNEHMER_GRENZE_VORJAHR)}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
        <div className={`h-1 rounded-full ${bar}`} style={{ width: `${share * 100}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-muted">
        {!ku.eligible ? (
          <span className="flex gap-1.5 text-danger"><IconAlert width={16} height={16} className="shrink-0" />Grenze überschritten. Sprich mit dem Finanzamt und stelle in den Firmendaten auf Regelbesteuerung um.</span>
        ) : (
          <>{formatEuro(c.euer.revenue)} von {formatEuro(KLEINUNTERNEHMER_GRENZE_VORJAHR)}{ku.foundingYear ? " im Gründungsjahr" : `, damit bleibst du auch ${c.year + 1} Kleinunternehmer`}</>
        )}
      </p>
      {!started && (
        <p className="mt-1 text-[13px] text-muted">
          <Link href="/einstellungen/steuer" className="link">Tätigkeitsbeginn eintragen</Link>, damit im Gründungsjahr die richtige Grenze gilt.
        </p>
      )}
    </div>
  );
}

function TaxDeadline({ d, today }: { d: TaxDeadlineType; today: string }) {
  const days = daysUntil(d.date, today);
  return (
    <Link href="/fristen" className="card flex items-center gap-3 px-5 py-3.5 transition-shadow duration-(--dur-fast) ease-out hover:shadow-raised">
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-muted">Nächste Steuerfrist</span>
        <span className="block truncate text-sm font-medium">{d.title}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-sm font-medium tabular-nums">{formatDate(d.date)}</span>
        <span className={`block text-[13px] ${days <= 14 ? "font-medium text-danger" : "text-muted"}`}>{days === 0 ? "heute" : days === 1 ? "morgen" : `in ${days} Tagen`}</span>
      </span>
    </Link>
  );
}
