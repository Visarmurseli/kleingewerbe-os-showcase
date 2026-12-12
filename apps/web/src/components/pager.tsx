import Link from "next/link";

/** Einträge je Seite in langen Listen. */
export const PAGE_SIZE = 50;

/** Seite aus ?seite=, begrenzt auf die vorhandenen Seiten (eine zu große Zahl zeigt die letzte Seite). */
export function pageNumber(raw: string | undefined, total: number, size = PAGE_SIZE): number {
  const pages = Math.max(1, Math.ceil(total / size));
  return Math.min(Math.max(1, Number.parseInt(raw ?? "1", 10) || 1), pages);
}

/** Link auf eine Liste mit Filtern; leere Werte und Seite 1 fallen weg. */
export function listHref(path: string, params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === "" || (k === "seite" && Number(v) <= 1)) continue;
    q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/**
 * Blättern in langen Listen: „Rechnungen 51–100 von 230“ mit „← Neuere“ und „Ältere →“.
 * Passt alles auf eine Seite, erscheint nichts.
 */
export function Pager({ page, total, href, noun, size = PAGE_SIZE, sorted = false, className = "" }: {
  page: number;
  total: number;
  href: (page: number) => string;
  /** Was gezählt wird, z. B. „Rechnungen“ */
  noun: string;
  size?: number;
  /** Nach etwas anderem als dem Datum sortiert: „Zurück“ und „Weiter“ statt „Neuere“ und „Ältere“ */
  sorted?: boolean;
  className?: string;
}) {
  const pages = Math.ceil(total / size);
  if (pages <= 1) return null;
  const n = (x: number) => x.toLocaleString("de-DE");
  const button = "btn-secondary";
  return (
    <nav aria-label="Seiten" className={`flex flex-wrap items-center justify-between gap-2 text-sm ${className}`}>
      <span className="text-neutral-600">{noun} {n((page - 1) * size + 1)}–{n(Math.min(page * size, total))} von {n(total)}</span>
      <span className="flex gap-2">
        {page > 1 && <Link href={href(page - 1)} className={button}>{sorted ? "← Zurück" : "← Neuere"}</Link>}
        {page < pages && <Link href={href(page + 1)} className={button}>{sorted ? "Weiter →" : "Ältere →"}</Link>}
      </span>
    </nav>
  );
}
