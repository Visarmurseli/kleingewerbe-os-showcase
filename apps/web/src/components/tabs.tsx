import Link from "next/link";
import type { CSSProperties } from "react";
import { TAB } from "./motion";

/**
 * Reiter innerhalb einer Seite (z. B. Kundenakte: Überblick · Verlauf · Dokumente), gleiche Optik wie die Bereichsreiter.
 * Jeder Reiter ist ein Link mit eigener Adresse; auf dem iPhone lässt sich die Leiste seitlich wischen.
 */
export function Tabs({ items, label, name, className = "" }: {
  /** short: kürzerer Name auf dem iPhone */
  items: { href: string; label: string; short?: string; count?: number; active: boolean }[];
  label: string;
  /** Kurzer CSS-Name (Buchstaben, Bindestrich), damit die Markierung beim Wechsel zum neuen Reiter gleitet */
  name: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={`-mx-6 overflow-x-auto px-6 [scrollbar-width:none] sm:mx-0 sm:px-0 ${className}`}>
      <div className="inline-flex gap-1 rounded-[0.75rem] bg-neutral-200/70 p-1 text-sm">
        {items.map((t) => (
          <Link key={t.href} href={t.href} scroll={false} transitionTypes={TAB} aria-current={t.active ? "page" : undefined}
            data-reiter={t.active ? "" : undefined} style={t.active ? ({ "--vt": `reiter-${name}` } as CSSProperties) : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[0.5625rem] px-3 py-1.5 transition-colors duration-(--dur-fast) ${t.active ? "bg-surface font-medium text-fg shadow-sm" : "text-neutral-700 hover:text-fg"}`}>
            {t.short ? <><span className="sm:hidden">{t.short}</span><span className="max-sm:hidden">{t.label}</span></> : t.label}
            {t.count != null && t.count > 0 && <span className="font-normal tabular-nums">{t.count}</span>}
          </Link>
        ))}
      </div>
    </nav>
  );
}
