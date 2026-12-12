import type { ReactNode } from "react";

export type TimelineItem = {
  key: string;
  /** Tag (YYYY-MM-DD) und, wenn bekannt, Uhrzeit (HH:MM) */
  date: string;
  time?: string;
  title: ReactNode;
  detail?: ReactNode;
  tone?: "neutral" | "success" | "warning" | "danger";
  /** Steht noch bevor (z. B. Fälligkeit): hohler Punkt */
  upcoming?: boolean;
};

const DOT = {
  neutral: "bg-neutral-400",
  success: "bg-green-600",
  warning: "bg-amber-500",
  danger: "bg-red-600",
} as const;

const day = (d: string) => d.split("-").reverse().join(".");

/** Sortierschlüssel: Tage ohne Uhrzeit stehen mittags */
export const timelineOrder = (a: TimelineItem, b: TimelineItem) =>
  `${a.date} ${a.time ?? "12:00"}`.localeCompare(`${b.date} ${b.time ?? "12:00"}`);

/** Verlauf als Zeitleiste: Punkt, Linie, Datum klein über dem Ereignis. */
export function Timeline({ items, className = "" }: { items: TimelineItem[]; className?: string }) {
  return (
    <ol className={`text-sm ${className}`}>
      {items.map((it, i) => (
        <li key={it.key} className="relative pb-4 pl-6 last:pb-0">
          {i < items.length - 1 && <span aria-hidden="true" className="absolute top-3 bottom-0 left-[4.5px] w-px bg-neutral-200" />}
          <span aria-hidden="true" className={`absolute top-1.5 left-0 size-2.5 rounded-full ${it.upcoming ? "border-2 border-neutral-300 bg-surface" : DOT[it.tone ?? "neutral"]}`} />
          <p className="text-xs text-muted tabular-nums">{day(it.date)}{it.time && `, ${it.time} Uhr`}</p>
          <p className={`mt-0.5 ${it.tone === "danger" ? "text-red-700" : ""} ${it.upcoming ? "text-neutral-600" : ""}`}>{it.title}</p>
          {it.detail && <div className="mt-0.5 text-xs text-muted">{it.detail}</div>}
        </li>
      ))}
    </ol>
  );
}
