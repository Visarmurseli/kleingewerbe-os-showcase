"use client";
import Link from "next/link";
import { type MouseEvent, type PointerEvent, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { completeTask, restoreTask, snoozeTask } from "@/app/(app)/eingang-actions";
import { createDraft } from "@/app/(app)/rechnungen/actions";
import type { Task, TaskGroup } from "@/lib/eingang";
import { IconCheck } from "./icons";
import { Menu } from "./menu";
import { SubmitButton } from "./submit-button";

const GROUPS: [TaskGroup, string][] = [["overdue", "Überfällig"], ["today", "Heute"], ["week", "Diese Woche"], ["later", "Demnächst"]];
const shortFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
const short = (date: string) => shortFmt.format(new Date(date));
/** Breite der Wischaktionen am iPhone (Später 70 + Erledigt 78) */
const OPEN = 148;

type Dates = { tomorrow: string; monday: string; week: string; max: string };

/**
 * Eingang der Startseite: eine Liste nach Dringlichkeit. Jede Zeile hat eine Aktion; „Später“ und „Erledigt“
 * erscheinen beim Darüberfahren oder per Tastatur, am iPhone per Wischen nach links. Erledigt zeigt einen Toast mit Rückgängig.
 */
export function Eingang({ tasks, hidden, dates, empty }: { tasks: Task[]; hidden: (Task & { back: string | null })[]; dates: Dates; empty?: string }) {
  const [gone, hide] = useOptimistic(new Set<string>(), (s, key: string) => new Set(s).add(key));
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [, startTransition] = useTransition();
  const list = tasks.filter((t) => !gone.has(t.key));
  const back = hidden.filter((t) => !gone.has(t.key));

  const remove = (t: Task, run: () => Promise<void>, message: string) => {
    setLeaving((s) => new Set(s).add(t.key));
    // Erst zuklappen lassen, dann ausblenden
    setTimeout(() => {
      startTransition(async () => {
        hide(t.key);
        try {
          await run();
        } catch {
          toast.error("Das hat nicht geklappt. Bitte noch einmal versuchen.");
        }
      });
      setLeaving((s) => { const n = new Set(s); n.delete(t.key); return n; });
    }, 200);
    toast(message, {
      description: t.title,
      action: { label: "Rückgängig", onClick: () => startTransition(() => restoreTask(t.key)) },
    });
  };
  const done = (t: Task) => remove(t, () => completeTask(t.key), "Als erledigt markiert");
  const later = (t: Task, date: string) => remove(t, () => snoozeTask(t.key, date), date === dates.tomorrow ? "Auf morgen verschoben" : `Verschoben auf ${short(date)}`);

  return (
    <section aria-labelledby="eingang" className="card p-2">
      <div className="flex items-center gap-2 px-3 pt-2">
        <h2 id="eingang" className="text-[1.0625rem] font-semibold">Eingang</h2>
        {list.length > 0 && <span className="rounded-full bg-neutral-100 px-1.5 text-xs font-medium tabular-nums text-neutral-700">{list.length}</span>}
      </div>
      {list.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 px-3 pb-5 pt-4 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-green-50 text-success"><IconCheck width={20} height={20} /></span>
          <p className="font-semibold">Alles erledigt</p>
          {empty && <p className="text-[13px] text-muted">{empty}</p>}
        </div>
      ) : (
        GROUPS.map(([group, label]) => {
          const items = list.filter((t) => t.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} role="group" aria-labelledby={`eingang-${group}`}>
              <h3 id={`eingang-${group}`} className={`eyebrow flex items-center gap-1.5 px-3 pb-0.5 pt-4 ${group === "overdue" ? "text-danger" : "text-muted"}`}>
                {group === "overdue" && <span aria-hidden className="size-1.5 rounded-full bg-danger" />}
                {label}
              </h3>
              <ul>
                {items.map((t, i) => (
                  <li key={t.key}
                    className={`grid transition-[grid-template-rows,opacity] duration-(--dur-base) ease-out ${leaving.has(t.key) ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]"}`}>
                    <div className={`relative min-h-0 min-w-0 ${leaving.has(t.key) ? "overflow-hidden" : ""} ${i > 0 ? "before:absolute before:inset-x-3 before:top-0 before:z-10 before:h-px before:bg-line" : ""}`}>
                      <Row task={t} dates={dates} onDone={() => done(t)} onLater={(d) => later(t, d)} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })
      )}
      {back.length > 0 && (
        <details className="group/aus mx-3 mt-3 border-t border-line pb-1 pt-2">
          <summary className="cursor-pointer list-none py-1 text-[13px] text-muted hover:text-fg [&::-webkit-details-marker]:hidden">
            {back.length} ausgeblendet <span aria-hidden className="inline-block transition-transform duration-(--dur-fast) group-open/aus:rotate-90">›</span>
          </summary>
          <ul className="mt-1 divide-y divide-line">
            {back.map((t) => {
              const restore = () => { hide(t.key); return restoreTask(t.key); };
              return (
                <li key={t.key} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{t.title}</span>
                    <span className="block text-[13px] text-muted">{t.back ? `kommt ${t.back === dates.tomorrow ? "morgen" : `am ${short(t.back)}`} wieder` : "erledigt"}</span>
                  </span>
                  <button type="button" className="btn-small shrink-0" aria-label={`Wieder zeigen: ${t.title}`} onClick={() => startTransition(restore)}>Zeigen</button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

function Row({ task: t, dates, onDone, onLater }: { task: Task; dates: Dates; onDone: () => void; onLater: (date: string) => void }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; base: number; active: boolean } | null>(null);
  const moved = useRef(false);
  const picker = useRef<HTMLInputElement>(null);

  // Wischen nur mit dem Finger; senkrecht scrollt die Seite weiter
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch" || t.fixed) return;
    drag.current = { x: e.clientX, y: e.clientY, base: dx, active: false };
    moved.current = false;
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    if (!d.active) {
      if (Math.abs(mx) < 8) return;
      if (Math.abs(e.clientY - d.y) > Math.abs(mx)) { drag.current = null; return; }
      d.active = true;
      moved.current = true;
      setDragging(true);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetischer Zeiger */ }
    }
    setDx(Math.max(-OPEN - 24, Math.min(0, d.base + mx)));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    setDragging(false);
    setDx((x) => (x < -OPEN / 2 ? -OPEN : 0));
  };
  // Nach dem Wischen keinen Klick auslösen; offene Zeile schließt beim Tippen
  const click = (e: MouseEvent) => {
    if (moved.current || dx !== 0) { e.preventDefault(); e.stopPropagation(); moved.current = false; setDx(0); }
  };

  const action = "href" in t.action
    ? <Link href={t.action.href} className="btn-small shrink-0">{t.action.label}</Link>
    : (
      <form action={createDraft} className="shrink-0">
        <input type="hidden" name="customerId" value={t.action.draftFor} />
        <input type="hidden" name="withJobs" value="1" />
        <SubmitButton variant="small">{t.action.label}</SubmitButton>
      </form>
    );

  return (
    // overflow-x-clip statt hidden: schneidet die gewischte Zeile ab, ohne das Menü „Später“ zu kappen
    <div className="relative overflow-x-clip rounded-[12px]">
      {!t.fixed && (
        // Unsichtbar, bis gewischt wird (sonst blitzen die Farben an den runden Ecken), für VoiceOver aber erreichbar
        <div className={`absolute inset-y-0 right-0 flex transition-opacity duration-(--dur-fast) pointer-fine:hidden ${dx || dragging ? "opacity-100" : "opacity-0"}`}>
          <button type="button" className="w-[70px] bg-neutral-200 text-sm font-medium" onClick={() => { setDx(0); onLater(dates.tomorrow); }}
            aria-label={`Später: ${t.title}`} title="Auf morgen verschieben">Später</button>
          <button type="button" className="w-[78px] bg-success-strong text-sm font-medium text-white" onClick={() => { setDx(0); onDone(); }}
            aria-label={`Erledigt: ${t.title}`}>Erledigt</button>
        </div>
      )}
      <div
        className={`group/row relative flex touch-pan-y items-center gap-2 rounded-[12px] bg-surface px-3 py-3 hover:bg-neutral-50 focus-within:bg-neutral-50 ${dragging ? "" : "transition-[translate,background-color] duration-(--dur-base) ease-drawer"}`}
        style={dx ? { translate: `${dx}px 0`, borderRadius: 0 } : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={click}>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{t.title}</p>
          <p className="truncate text-[13px] text-muted">{t.sub}</p>
        </div>
        {!t.fixed && (
          <div className="hidden items-center gap-1 opacity-0 transition-opacity duration-(--dur-fast) group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-fine:flex">
            <Menu label={`Später: ${t.title}`} className="rounded-md px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-200 aria-expanded:bg-neutral-200"
              items={[
                { label: "Morgen", hint: short(dates.tomorrow), onSelect: () => onLater(dates.tomorrow) },
                { label: "Nächsten Montag", hint: short(dates.monday), onSelect: () => onLater(dates.monday) },
                { label: "In einer Woche", hint: short(dates.week), onSelect: () => onLater(dates.week) },
                { label: "Datum wählen …", onSelect: () => { const p = picker.current; if (!p) return; try { p.showPicker(); } catch { p.focus(); } } },
              ]}>
              Später
            </Menu>
            <input ref={picker} type="date" tabIndex={-1} aria-hidden className="sr-only" min={dates.tomorrow} max={dates.max}
              onChange={(e) => { if (e.target.value) onLater(e.target.value); }} />
            <button type="button" title="Erledigt" aria-label={`Erledigt: ${t.title}`} onClick={onDone}
              className="grid size-7 place-items-center rounded-full border-[1.5px] border-neutral-500 text-neutral-700 transition-colors hover:border-success hover:bg-green-50 hover:text-success">
              <IconCheck width={14} height={14} strokeWidth={2.25} />
            </button>
          </div>
        )}
        {action}
      </div>
    </div>
  );
}
