import { addDays, formatEuro, monthTitle, utcToLocal } from "@kos/core";
import { and, eq, sql } from "@kos/db";
import { type organizations, taskSnoozes } from "@kos/db/schema";
import { type BackupStatus, backupStatus } from "./backup";
import { type Cockpit, loadOpenInvoices, loadPastWithoutJob, overdueOf } from "./cockpit";
import { db } from "./db";
import { actionLabel, type DeadlineView, loadDeadlines } from "./deadlines";
import { formatDate } from "./invoices";
import { ago, dayLabel, plural } from "./text";

/**
 * Eingang auf der Startseite: alles, was zu tun ist, in einer Liste nach Dringlichkeit.
 * Jede Aufgabe hat genau eine Aktion. „Später“ und „Erledigt“ merkt sich task_snoozes unter dem Schlüssel.
 */
export type TaskGroup = "overdue" | "today" | "week" | "later";

export type TaskAction =
  | { label: string; href: string }
  /** Rechnungsentwurf mit allen offenen Einsätzen des Kunden anlegen */
  | { label: string; draftFor: string };

export type Task = {
  /** Merkt sich „Später“ und „Erledigt“. Enthält, was sich ändern muss, damit eine erledigte Aufgabe wiederkommt. */
  key: string;
  group: TaskGroup;
  title: string;
  sub: string;
  action: TaskAction;
  /** Störungen (Datensicherung) lassen sich nicht wegklicken */
  fixed?: boolean;
};

type Sources = {
  today: string;
  backup?: BackupStatus;
  deadlines?: DeadlineView[];
  overdue?: Cockpit["overdue"];
  pastWithoutJob?: Cockpit["pastWithoutJob"];
  inbox?: number;
  months?: string[];
  cockpit?: Pick<Cockpit, "unbilled" | "canInvoiceOver250" | "drafts" | "bankOpen" | "expensesNoReceipt" | "expensesUnpaid" | "quotes">;
};

/** Erste Zeile von backup-fehler.log ohne Zeitstempel, z. B. „pg_dump meldet einen Fehler.“ */
const backupReason = (text: string) => (text.split("\n")[0] ?? "").replace(/^.*?fehlgeschlagen:\s*/, "").slice(0, 120) || "Grund unter Datensicherung.";

function backupTask(b: BackupStatus): Task | null {
  const action = { label: "Prüfen", href: "/einstellungen/datensicherung" };
  switch (b.state) {
    case "stale": return { key: "backup", group: "overdue", fixed: true, title: "Datensicherung veraltet", sub: `Letzte Sicherung ${ago(b.latest.at)}. Läuft Docker Desktop?`, action };
    case "broken": return { key: "backup", group: "overdue", fixed: true, title: "Letzte Datensicherung beschädigt", sub: "Oft ist das Laufwerk voll.", action };
    case "failed": return { key: "backup", group: "overdue", fixed: true, title: "Datensicherung fehlgeschlagen", sub: backupReason(b.error.text), action };
    case "unreadable": return { key: "backup", group: "overdue", fixed: true, title: "Sicherungsordner nicht erreichbar", sub: "Ist das Laufwerk für die Sicherungen angeschlossen?", action };
    case "none": return { key: "backup", group: "today", fixed: true, title: "Noch keine Datensicherung", sub: "Die erste entsteht kurz nach dem Start.", action };
    default: return null;
  }
}

const inDays = (d: number) => (d === 0 ? "heute" : d === 1 ? "morgen" : d < 0 ? (d === -1 ? "seit gestern" : `seit ${-d} Tagen`) : `in ${d} Tagen`);

/** Alle Aufgaben aus den Daten, in Reihenfolge der Dringlichkeit (ohne Später/Erledigt). */
export function buildTasks(s: Sources): Task[] {
  const t: Task[] = [];
  const b = s.backup && backupTask(s.backup);
  if (b) t.push(b);

  for (const d of s.deadlines ?? []) {
    if (d.state !== "overdue" && d.state !== "due" && d.days > 14) continue;
    const group: TaskGroup = d.days < 0 ? "overdue" : d.days === 0 ? "today" : d.days <= 7 ? "week" : "later";
    t.push({
      key: `frist:${d.id}:${d.actionOn}`, group, title: d.title,
      sub: `${actionLabel(d)} ${formatDate(d.actionOn)}${d.days < 0 ? ", verpasst" : `, ${inDays(d.days)}`}`,
      action: { label: "Öffnen", href: "/fristen" },
    });
  }

  const overdue = s.overdue ?? [];
  for (const r of overdue.slice(0, 5)) {
    const level = r.dunningLevel;
    t.push({
      key: `rechnung:${r.id}:${level ?? "-"}`, group: "overdue",
      title: `${r.number} · ${r.customer}`,
      sub: `${formatEuro(r.open)} · ${r.daysOverdue === 1 ? "seit 1 Tag" : `seit ${r.daysOverdue} Tagen`} überfällig${level != null ? ` · ${level === 0 ? "Zahlungserinnerung" : `${level}. Mahnung`} erstellt` : ""}`,
      action: { label: level == null ? "Erinnern" : "Mahnen", href: `/rechnungen/${r.id}#mahnwesen` },
    });
  }
  if (overdue.length > 5) {
    t.push({
      key: `rechnungen:${overdue.length}`, group: "overdue",
      title: `${overdue.length - 5} weitere überfällige Rechnungen`, sub: `zusammen ${formatEuro(overdue.slice(5).reduce((x, r) => x + r.open, 0))}`,
      action: { label: "Ansehen", href: "/rechnungen" },
    });
  }

  for (const a of s.pastWithoutJob ?? []) {
    const local = utcToLocal(a.startsAt);
    t.push({
      key: `termin:${a.id}`, group: "today",
      title: a.customer ? `${a.title} · ${a.customer}` : a.title,
      sub: `${dayLabel(local.date, s.today)} ${local.time} · noch kein Einsatz erfasst`,
      action: { label: "Erfassen", href: `/einsaetze/neu?termin=${a.id}` },
    });
  }

  if (s.inbox) {
    t.push({
      key: `belege:${s.inbox}`, group: "today",
      title: `${plural(s.inbox, "neuer Beleg", "neue Belege")} im Postfach`, sub: "als Ausgabe erfassen oder verwerfen",
      action: { label: "Zuordnen", href: "/ausgaben/eingang" },
    });
  }

  const c = s.cockpit;
  for (const g of c?.unbilled ?? []) {
    t.push({
      key: `abrechnen:${g.customerId}:${g.count}`, group: "week",
      title: `${g.name} abrechnen`,
      sub: `${plural(g.count, "Einsatz", "Einsätze")} seit ${formatDate(g.since)} · ${formatEuro(g.sum)}${!c!.canInvoiceOver250 && g.sum > 250_00 ? " · über 250 € erst mit Steuernummer" : ""}`,
      action: { label: "Abrechnen", draftFor: g.customerId },
    });
  }

  const month = s.months?.[0];
  if (month) {
    const more = (s.months?.length ?? 1) - 1;
    t.push({
      key: `monat:${month}`, group: "week",
      title: `Monatsabschluss ${monthTitle(month)}`,
      sub: `Belege, Bank und Abrechnungen in fünf Minuten prüfen${more > 0 ? `, danach noch ${more === 1 ? "1 Monat" : `${more} Monate`}` : ""}`,
      action: { label: "Starten", href: `/buchhaltung/monatsabschluss?monat=${month}` },
    });
  }

  if (c?.drafts) {
    t.push({ key: `entwuerfe:${c.drafts}`, group: "week", title: plural(c.drafts, "Rechnungsentwurf", "Rechnungsentwürfe"), sub: "noch nicht festgeschrieben und verschickt", action: { label: "Ansehen", href: "/rechnungen?status=entwuerfe" } });
  }
  if (c?.bankOpen) {
    t.push({ key: `bank:${c.bankOpen}`, group: "later", title: `${plural(c.bankOpen, "Kontoumsatz", "Kontoumsätze")} ohne Zuordnung`, sub: "keiner Rechnung oder Ausgabe zugeordnet", action: { label: "Zuordnen", href: "/buchhaltung/bank" } });
  }
  if (c?.expensesNoReceipt) {
    t.push({ key: `ohne-beleg:${c.expensesNoReceipt}`, group: "later", title: `${plural(c.expensesNoReceipt, "Ausgabe", "Ausgaben")} ohne Beleg`, sub: "Ohne Beleg erkennt das Finanzamt sie oft nicht an.", action: { label: "Ansehen", href: "/ausgaben" } });
  }
  if (c?.expensesUnpaid.count) {
    t.push({ key: `unbezahlt:${c.expensesUnpaid.count}`, group: "later", title: plural(c.expensesUnpaid.count, "unbezahlte Ausgabe", "unbezahlte Ausgaben"), sub: `${formatEuro(c.expensesUnpaid.sum)}, zählen erst nach Bezahlung`, action: { label: "Ansehen", href: "/ausgaben?offen=1" } });
  }
  if (c?.quotes.expired) {
    t.push({ key: `angebote:${c.quotes.expired}`, group: "later", title: `${plural(c.quotes.expired, "Angebot", "Angebote")} abgelaufen`, sub: "nachfragen oder als abgelehnt markieren", action: { label: "Ansehen", href: "/angebote" } });
  }
  return t;
}

/** Heute ausgeblendete Schlüssel: Wert null = erledigt, sonst ausgeblendet bis einschließlich diesem Tag */
export async function hiddenTaskKeys(organizationId: string, today: string): Promise<Map<string, string | null>> {
  const rows = await db.select({ key: taskSnoozes.key, until: taskSnoozes.until }).from(taskSnoozes)
    .where(and(eq(taskSnoozes.organizationId, organizationId), sql`(${taskSnoozes.until} is null or ${taskSnoozes.until} >= ${today})`));
  return new Map(rows.map((r) => [r.key, r.until]));
}

export const visible = (tasks: Task[], hidden: Map<string, string | null>) => tasks.filter((t) => t.fixed || !hidden.has(t.key));
/** Ausgeblendete Aufgaben, die es noch gibt, mit dem Tag, an dem sie wiederkommen (null = erledigt) */
export const hiddenTasks = (tasks: Task[], hidden: Map<string, string | null>) =>
  tasks.filter((t) => !t.fixed && hidden.has(t.key)).map((t) => {
    const until = hidden.get(t.key);
    return { ...t, back: until ? addDays(until, 1) : null };
  });
export const urgent = (tasks: Task[]) => tasks.filter((t) => t.group === "overdue" || t.group === "today").length;

/** Zahl an „Start“ in der Navigation: was überfällig oder heute dran ist. Nur die schnellen Abfragen. */
export async function urgentTaskCount(org: typeof organizations.$inferSelect, today: string, inbox: number): Promise<number> {
  const [open, pastWithoutJob, deadlines, hidden] = await Promise.all([
    loadOpenInvoices(org.id),
    loadPastWithoutJob(org.id, today),
    loadDeadlines(org.id, today),
    hiddenTaskKeys(org.id, today),
  ]);
  const tasks = buildTasks({ today, backup: await backupStatus(), deadlines, overdue: overdueOf(open, today), pastWithoutJob, inbox });
  return urgent(visible(tasks, hidden));
}

/** Datumsvorschläge für „Später“ */
export function snoozeDates(today: string) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sonntag
  const monday = addDays(today, ((8 - weekday) % 7) || 7);
  return { tomorrow: addDays(today, 1), monday, week: addDays(today, 7), max: addDays(today, 366) };
}
