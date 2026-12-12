import Link from "next/link";
import type { ReactNode } from "react";
import { IconChevronRight } from "./icons";
import { FORWARD } from "./motion";

/*
 * Listen in Klar 2.0: am Desktop (ab 1024 px) eine Tabelle mit sortierbaren Spalten,
 * auf dem iPhone eine Liste mit Titel groß, Betrag rechts und Status darunter.
 * Sortiert wird auf dem Server über ?sort=betrag (aufsteigend) oder ?sort=-betrag (absteigend).
 */

export type Sort = { key: string; desc: boolean };

/** ?sort= lesen; unbekannte Spalten fallen auf die Standardsortierung zurück. */
export function parseSort(raw: string | undefined, keys: readonly string[], fallback: Sort): Sort {
  const desc = raw?.startsWith("-") ?? false;
  const key = desc ? raw!.slice(1) : raw;
  return key && keys.includes(key) ? { key, desc } : fallback;
}

/** Wert für ?sort=; die Standardsortierung braucht keinen. */
export function sortParam(sort: Sort, fallback: Sort): string | null {
  return sort.key === fallback.key && sort.desc === fallback.desc ? null : `${sort.desc ? "-" : ""}${sort.key}`;
}

export type Column<T> = {
  /** Name der Spalte in ?sort=; ohne first ist sie nicht sortierbar. */
  key: string;
  label: string;
  cell: (row: T) => ReactNode;
  /** Richtung beim ersten Klick: Text aufsteigend, Datum und Betrag meist absteigend. */
  first?: "asc" | "desc";
  /** Beträge: rechtsbündig mit gleich breiten Ziffern */
  numeric?: boolean;
  /** Diese Spalte trägt den Link der Zeile (sonst die erste); ihr Text ist der Name des Links. */
  primary?: boolean;
  className?: string;
};

export type MobileRow = { title: ReactNode; amount?: ReactNode; meta?: ReactNode };

export function DataTable<T>({ label, rows, rowKey, href, columns, mobile, sort, sortHref, rowClassName, className = "" }: {
  /** Was die Tabelle zeigt, für Screenreader */
  label: string;
  rows: T[];
  rowKey: (row: T) => string;
  href: (row: T) => string;
  columns: Column<T>[];
  mobile: (row: T) => MobileRow;
  /** Ohne sort und sortHref sind die Spalten nicht sortierbar (kurze Listen, z. B. in der Kundenakte). */
  sort?: Sort;
  sortHref?: (sort: Sort) => string;
  rowClassName?: (row: T) => string;
  className?: string;
}) {
  const linked = Math.max(0, columns.findIndex((c) => c.primary));
  return (
    <div className={`card overflow-hidden ${className}`}>
      <table className="hidden w-full text-sm lg:table">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <th key={c.key} scope="col" aria-sort={active ? (sort!.desc ? "descending" : "ascending") : undefined}
                  className={`px-4 py-2.5 font-medium whitespace-nowrap ${c.numeric ? "text-right" : ""} ${c.className ?? ""}`}>
                  {c.first && sort && sortHref ? (
                    <Link href={sortHref({ key: c.key, desc: active ? !sort.desc : c.first === "desc" })} scroll={false}
                      className={`group inline-flex items-center gap-1 rounded hover:text-fg ${active ? "text-fg" : ""}`}>
                      {c.label}
                      <IconChevronRight width={12} height={12} strokeWidth={2.4}
                        className={`transition-opacity duration-(--dur-fast) ${active ? "" : "opacity-0 group-hover:opacity-60"} ${(active ? sort.desc : c.first === "desc") ? "rotate-90" : "-rotate-90"}`} />
                    </Link>
                  ) : c.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {rows.map((r) => (
            <tr key={rowKey(r)} className={`relative hover:bg-neutral-50 ${rowClassName?.(r) ?? ""}`}>
              {columns.map((c, i) => (
                <td key={c.key} className={`px-4 py-3 align-top ${c.numeric ? "text-right tabular-nums" : ""} ${c.className ?? ""}`}>
                  {i === linked ? (
                    // Die ganze Zeile ist der Link; Knöpfe in anderen Spalten liegen mit relative z-10 darüber.
                    <Link href={href(r)} transitionTypes={FORWARD} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus">
                      {c.cell(r)}
                    </Link>
                  ) : c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-neutral-100 lg:hidden">
        {rows.map((r) => {
          const m = mobile(r);
          return (
            <li key={rowKey(r)} className={rowClassName?.(r)}>
              <Link href={href(r)} transitionTypes={FORWARD} className="block px-4 py-3 hover:bg-neutral-50 focus-visible:-outline-offset-2">
                <span className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 truncate font-medium">{m.title}</span>
                  {m.amount != null && <span className="shrink-0 font-medium tabular-nums">{m.amount}</span>}
                </span>
                {m.meta && <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">{m.meta}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Filter über einer Liste mit Zählern: „Offen 5 · Entwürfe 1 · Bezahlt 23 · Alle“. */
export function FilterChips({ items, label = "Filter", className = "" }: {
  items: { href?: string; label: ReactNode; count?: number; active?: boolean }[];
  label?: string;
  className?: string;
}) {
  return (
    // iPhone: eine Zeile zum Wischen statt umbrechender Filter; py-1 lässt Platz für den Fokusrahmen
    <nav aria-label={label} className={`-mx-6 -my-1 flex items-center gap-2 overflow-x-auto px-6 py-1 [scrollbar-width:none] *:shrink-0 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 ${className}`}>
      {items.map((it, i) => {
        const body = (
          <>
            {it.label}
            {it.count != null && <span className={`tabular-nums ${it.active ? "text-neutral-300" : "text-muted"}`}>{it.count.toLocaleString("de-DE")}</span>}
          </>
        );
        const cls = it.active ? "chip-active" : "chip";
        const current = it.active ? "page" : undefined;
        return it.href ? (
          <Link key={i} href={it.href} className={cls} aria-current={current}>{body}</Link>
        ) : (
          <span key={i} className={cls} aria-current={current}>{body}</span>
        );
      })}
    </nav>
  );
}
