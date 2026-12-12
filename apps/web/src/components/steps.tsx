"use client";
import Link from "next/link";

/**
 * Schrittfolge (Klar 2.0): „Schritt 3 von 5“ mit Titel und einem Balken je Schritt. Erledigte Schritte lassen sich
 * antippen, um zurückzuspringen. Für Übergabeprotokoll und Monatsabschluss.
 */
export function Steps({ titles, current, onSelect, hrefs, done = [] }: {
  titles: string[];
  current: number;
  onSelect?: (i: number) => void;
  /** Statt onSelect: jeder Schritt ist eine eigene Adresse (z. B. ?schritt=2) */
  hrefs?: string[];
  /** Schritte mit Haken (sonst gelten alle vor dem aktuellen als erledigt) */
  done?: boolean[];
}) {
  return (
    <nav aria-label="Schritte" className="space-y-2">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold">{titles[current]}</span>
        <span className="tabular-nums text-muted" aria-live="polite">Schritt {current + 1} von {titles.length}</span>
      </p>
      <ol className="flex gap-1">
        {titles.map((t, i) => {
          const finished = done[i] ?? i < current;
          const label = `Schritt ${i + 1}: ${t}${finished ? " (erledigt)" : ""}`;
          const bar = <span className={`block h-1 rounded-full transition-colors duration-200 ease-out ${i === current ? "bg-fg" : finished ? "bg-neutral-400 group-hover:bg-neutral-600" : "bg-neutral-200 group-hover:bg-neutral-300"}`} />;
          return (
            <li key={t} className="flex-1">
              {hrefs && i !== current ? (
                <Link href={hrefs[i]!} aria-label={label} className="group block py-2">{bar}</Link>
              ) : (
                <button type="button" disabled={!onSelect || i === current} onClick={() => onSelect?.(i)}
                  aria-current={i === current ? "step" : undefined} aria-label={label}
                  className="group block w-full py-2 disabled:pointer-events-none">
                  {bar}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
