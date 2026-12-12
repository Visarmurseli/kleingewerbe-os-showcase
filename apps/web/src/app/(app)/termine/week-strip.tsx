"use client";
import Link from "next/link";
import { useState } from "react";
import { FORWARD } from "@/components/motion";
import { StatusPill } from "@/components/states";
import type { WeekDay } from "./week";

/** Wochenstreifen auf dem iPhone (Konzept v3, E3): Mo bis So mit Punkt für Tage mit Terminen, darunter der gewählte Tag. */
export function WeekStrip({ days, initial }: { days: WeekDay[]; initial: number }) {
  const [at, setAt] = useState(initial);
  const day = days[at] ?? days[0]!;
  return (
    <div>
      <div className="card grid grid-cols-7 p-1.5" role="group" aria-label="Tag wählen">
        {days.map((d, i) => {
          const sel = i === at;
          return (
            <button key={d.date} type="button" onClick={() => setAt(i)} aria-pressed={sel}
              className="flex flex-col items-center gap-0.5 rounded-lg py-1.5 transition-colors duration-(--dur-fast) active:bg-neutral-100">
              <span className="text-[11px] font-medium text-muted">{d.short}</span>
              <span className={`grid size-8 place-items-center rounded-full text-[15px] font-semibold tabular-nums transition-colors duration-(--dur-fast) ${sel ? "bg-accent text-on-accent" : d.today ? "text-danger" : ""}`}>{d.num}</span>
              <span className={`size-1 rounded-full ${d.items.length ? "bg-neutral-500" : "bg-transparent"}`} />
              <span className="sr-only">{`, ${d.long}${d.items.length ? `, ${d.items.length} ${d.items.length === 1 ? "Termin" : "Termine"}` : ""}`}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-3">
        <h2 className="font-semibold" aria-live="polite">{day.long}{day.today && " · heute"}</h2>
        <Link href={`/termine/neu?datum=${day.date}`} className="link shrink-0 text-sm">Termin anlegen</Link>
      </div>
      {day.items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Keine Termine.</p>
      ) : (
        <ul className="card mt-2 divide-y divide-line overflow-hidden">
          {day.items.map((a) => (
            <li key={a.id}>
              <Link href={`/termine/${a.id}`} transitionTypes={FORWARD} className={`flex gap-3 px-4 py-3 text-sm active:bg-neutral-50 ${a.status === "cancelled" ? "text-muted" : ""}`}>
                <span className={`w-1 shrink-0 rounded-full ${a.status !== "planned" ? "bg-neutral-300" : a.transfer ? "bg-tint-blue" : "bg-tint-pink"}`} aria-hidden="true" />
                <span className="w-12 shrink-0 tabular-nums text-muted">{a.from}<span className="block">{a.to}</span></span>
                <span className={`min-w-0 flex-1 ${a.status === "cancelled" ? "line-through" : ""}`}>
                  <span className="block font-medium">{a.title}</span>
                  {a.customer && <span className="block text-muted">{a.customer}</span>}
                  {a.place && <span className="block truncate text-xs text-muted">{a.place}</span>}
                </span>
                {a.status !== "planned" && <StatusPill tone={a.status === "done" ? "success" : "neutral"} className="self-center">{a.status === "done" ? "Erledigt" : "Abgesagt"}</StatusPill>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
