"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type CSSProperties, useEffect, useRef } from "react";
import { type AreaTab, locate } from "@/lib/areas";
import { TAB } from "./motion";
import { useNavCounts } from "./nav-counts";

/**
 * Reiter des Bereichs über dem Seitentitel (Rechnungen · Angebote · Abos · Einnahmen).
 * Passen sie nicht in die Breite (iPhone), lässt sich die Leiste seitlich wischen; der aktive Reiter ist sichtbar.
 */
export function AreaTabs({ onlyOnTabPage = false }: { onlyOnTabPage?: boolean }) {
  const path = usePathname();
  const counts = useNavCounts();
  const nav = useRef<HTMLElement>(null);
  const here = locate(path);

  useEffect(() => {
    const el = nav.current;
    const active = el?.querySelector<HTMLElement>("[aria-current=page]");
    if (!el || !active) return;
    const over = active.getBoundingClientRect().right - el.getBoundingClientRect().right;
    if (over > 0) el.scrollLeft += over + 16;
  }, [path]);

  if (!here || here.area.tabs.length < 2) return null;
  // Platzhalter beim Laden: Reiter nur auf den Seiten der Reiter selbst, nicht auf Detailseiten darunter.
  if (onlyOnTabPage && !isTabPage(path, here.tab)) return null;
  return (
    <nav ref={nav} aria-label={here.area.label} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 print:hidden">
      <div className="inline-flex gap-1 rounded-[0.75rem] bg-neutral-200/70 p-1 text-sm">
        {here.area.tabs.map((t) => {
          const active = t === here.tab;
          const count = counts.find((c) => c.href === t.href && c.n > 0);
          return (
            // Der aktive Reiter heißt beim Seitenwechsel immer gleich; so gleitet seine weiße Fläche zum neuen (globals.css).
            <Link key={t.href} href={t.href} transitionTypes={TAB} aria-current={active ? "page" : undefined}
              data-reiter={active ? "" : undefined} style={active ? ({ "--vt": `reiter-${here.area.key}` } as CSSProperties) : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[0.5625rem] px-3 py-1.5 transition-colors duration-(--dur-fast) ${active ? "bg-surface font-medium text-fg shadow-sm" : "text-neutral-700 hover:text-fg"}`}>
              {t.label}
              {count && <><span aria-hidden="true" className="rounded-full bg-fg px-1.5 text-[11px] font-semibold leading-4 text-surface tabular-nums">{count.n}</span><span className="sr-only">, {count.text}</span></>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Ist die Adresse die Seite des Reiters selbst (Liste), nicht eine Unterseite wie eine Rechnung? */
export const isTabPage = (path: string, tab: AreaTab) => path === tab.href || Boolean(tab.match && (path === tab.match || path.startsWith(`${tab.match}/`)));
