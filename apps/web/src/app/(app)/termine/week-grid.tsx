import Link from "next/link";
import { FORWARD } from "@/components/motion";
import { lanes, type WeekDay, type WeekItem } from "./week";

const HOUR = 48;

function tone(a: WeekItem) {
  if (a.status !== "planned") return "border-neutral-400 bg-neutral-50 text-neutral-700";
  return a.transfer ? "border-tint-blue bg-tint-blue/10" : "border-tint-pink bg-tint-pink/10";
}

/**
 * Wochenraster am Desktop (Konzept v3, E3): 7 Spalten, Stunden von 7 bis 20 Uhr (länger, wenn ein Termin früher
 * oder später liegt), Termine als Blöcke. Ein Klick in eine freie Stunde legt dort einen Termin an.
 */
export function WeekGrid({ days, nowMinute }: { days: WeekDay[]; nowMinute: number | null }) {
  const all = days.flatMap((d) => d.items);
  const first = Math.min(7, ...all.map((a) => Math.floor(a.start / 60)));
  const last = Math.max(20, ...all.map((a) => Math.ceil(a.end / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const y = (min: number) => ((min - first * 60) / 60) * HOUR;
  const cols = "grid grid-cols-[3.25rem_repeat(7,minmax(0,1fr))]";

  return (
    <div className="card overflow-hidden" data-week-grid>
      <div className={`${cols} border-b border-line`}>
        <span />
        {days.map((d) => (
          <div key={d.date} className="border-l border-line px-2 py-2 text-center">
            <span className="block text-xs font-medium text-muted">{d.short}</span>
            <span className={`mx-auto mt-0.5 grid size-8 place-items-center rounded-full text-lg font-semibold tabular-nums ${d.today ? "bg-accent text-on-accent" : ""}`}>{d.num}</span>
          </div>
        ))}
      </div>
      <div className={`${cols} relative`} style={{ height: hours.length * HOUR }}>
        <div className="relative" aria-hidden="true">
          {hours.slice(1).map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted" style={{ top: (h - first) * HOUR }}>{h}:00</span>
          ))}
        </div>
        {days.map((d) => (
          <div key={d.date} className="relative border-l border-line" aria-label={d.long} role="group" data-today={d.today || undefined}>
            {hours.map((h) => (
              <Link key={h} href={`/termine/neu?datum=${d.date}&von=${String(h).padStart(2, "0")}:00`} tabIndex={-1}
                aria-label={`Termin am ${d.long} um ${h} Uhr anlegen`}
                className="group absolute inset-x-0 border-t border-line/70 transition-colors duration-(--dur-fast) first:border-t-0 hover:bg-neutral-50"
                style={{ top: (h - first) * HOUR, height: HOUR }}>
                <span className="hidden px-1.5 pt-1 text-[11px] text-muted group-hover:block">+ {h}:00</span>
              </Link>
            ))}
            {lanes(d.items).map(({ item: a, lane, of }) => (
              <Link key={a.id} href={`/termine/${a.id}`} transitionTypes={FORWARD}
                className={`absolute z-10 overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-xs leading-tight shadow-sm transition-[filter] duration-(--dur-fast) hover:brightness-95 ${tone(a)}`}
                style={{ top: y(a.start) + 1, height: Math.max(y(a.end) - y(a.start) - 2, 22), left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)` }}>
                <span className={`block font-semibold ${a.status === "cancelled" ? "line-through" : ""}`}>{a.title}</span>
                <span className="block tabular-nums text-neutral-700">{a.from}–{a.to}{a.status === "done" && " · erledigt"}{a.status === "cancelled" && " · abgesagt"}</span>
                {a.customer && <span className="block truncate text-neutral-700">{a.customer}</span>}
              </Link>
            ))}
            {d.today && nowMinute != null && nowMinute >= first * 60 && nowMinute <= last * 60 && (
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-danger" style={{ top: y(nowMinute) }}>
                <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-danger" />
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
