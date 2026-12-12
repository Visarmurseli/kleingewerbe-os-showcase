import { DEADLINE_KINDS, type DeadlineKind, todayLocal } from "@kos/core";
import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton, SecondaryButton } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { actionLabel, type DeadlineView, loadDeadlines } from "@/lib/deadlines";
import { formatDate } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";
import { completeDeadline } from "./actions";

export const metadata: Metadata = { title: "Fristen" };

const GROUPS = [
  { state: "overdue", title: "Überfällig", tone: "text-red-700" },
  { state: "due", title: "Jetzt dran", tone: "text-amber-700" },
  { state: "upcoming", title: "In den nächsten 90 Tagen", tone: "text-neutral-900" },
  { state: "later", title: "Später", tone: "text-neutral-900" },
] as const;

const REPEAT: Record<number, string> = { 1: "monatlich", 3: "vierteljährlich", 6: "halbjährlich", 12: "jährlich", 24: "alle 2 Jahre" };

function when(d: DeadlineView) {
  if (d.days === 0) return "heute";
  if (d.days < 0) return d.days === -1 ? "seit gestern" : `seit ${-d.days} Tagen`;
  return d.days === 1 ? "morgen" : `in ${d.days} Tagen`;
}

export default async function Fristen() {
  const { organization } = await requireOrganization();
  const list = await loadDeadlines(organization.id, todayLocal());

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <PageHeader title="Fristen" action={<LinkButton href="/fristen/neu" primary>Frist anlegen</LinkButton>}>
        Ablauf- und Kündigungstermine von Versicherungen, Verträgen, Führerschein und Fahrzeug. Die Übersicht und dein Kalender-Abo erinnern dich rechtzeitig.
      </PageHeader>

      {list.length === 0 && (
        <p className="card p-6 text-sm text-neutral-600">
          Noch keine Fristen. Leg zum Beispiel deine Kfz-Versicherung, den Beitrag zur BG Verkehr und das Ablaufdatum deines Führerscheins an.
        </p>
      )}

      {GROUPS.map((g) => {
        const rows = list.filter((d) => d.state === g.state);
        if (rows.length === 0) return null;
        return (
          <section key={g.state} className="space-y-2">
            <h2 className={`text-sm font-semibold ${g.tone}`}>{g.title}</h2>
            <ul className="card divide-y divide-neutral-100 overflow-hidden">
              {rows.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm" data-testid="deadline">
                  <div className="min-w-0">
                    <Link href={`/fristen/${d.id}`} className="link font-medium">{d.title}</Link>
                    <p className="text-neutral-600">
                      {actionLabel(d)} {formatDate(d.actionOn)} ({when(d)})
                      {d.noticeMonths > 0 && ` · läuft bis ${formatDate(d.dueOn)}`}
                      {d.repeatMonths > 0 && ` · ${REPEAT[d.repeatMonths] ?? `alle ${d.repeatMonths} Monate`}`}
                    </p>
                    <p className="text-xs text-muted">{DEADLINE_KINDS[d.kind as DeadlineKind] ?? d.kind}{d.note ? ` · ${d.note}` : ""}</p>
                  </div>
                  {(d.state === "overdue" || d.state === "due") && (
                    <form action={completeDeadline.bind(null, d.id)}>
                      <SecondaryButton>{d.repeatMonths > 0 ? "Erledigt, nächste Frist" : "Erledigt"}</SecondaryButton>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
