"use client";
import { addMonths, monthTitle, todayLocal } from "@kos/core";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { type Hit, search } from "@/app/(app)/suche/actions";
import { AREAS, CAPTURE, locate, SETTINGS } from "@/lib/areas";
import { IconSearch } from "./icons";

const OPEN_EVENT = "kos:suche";
const HELP_EVENT = "kos:kuerzel";
const RECENT_KEY = "kos-zuletzt";

/** Öffnet die Befehlssuche von überall (Suchfeld der Seitenleiste, Icon-Leiste, Mehr-Sheet). */
export const openSearch = () => window.dispatchEvent(new Event(OPEN_EVENT));

/** Groß/klein und Umlaute egal: „uberfuhrung“ findet „Überführung“ */
const fold = (s: string) => s.toLocaleLowerCase("de-DE").normalize("NFD").replace(/[̀-ͯ]/g, "");

const GROUP_ORDER = ["Zuletzt geöffnet", "Aktionen", "Kunden", "Rechnungen und Angebote", "Einsätze", "Ausgaben", "Leistungen", "Unterlagen", "Seiten"];

/** Seiten und Einstellungen, in denen die Suche ohne Server findet */
const PAGES: Hit[] = [
  ...AREAS.flatMap((a) => a.tabs.map((t) => ({ group: "Seiten", label: t.label, sub: a.label === t.label ? undefined : a.label, href: t.href }))),
  { group: "Seiten", label: "Monatsabschluss", sub: "Geld", href: "/buchhaltung/monatsabschluss" },
  { group: "Seiten", label: "Anlage EÜR", sub: "Geld · Werte für Mein ELSTER", href: "/buchhaltung/euer" },
  { group: "Seiten", label: "E-Rechnung einlesen", sub: "Geld · XRechnung, ZUGFeRD", href: "/ausgaben/e-rechnung" },
  ...SETTINGS.map((s) => ({ group: "Seiten", label: s.label, sub: `Einstellungen · ${s.hint}`, href: s.href })),
];

function readRecent(): Hit[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((h) => typeof h?.href === "string" && typeof h?.label === "string") : [];
  } catch {
    return [];
  }
}

function remember(hit: Hit) {
  if (!["Kunden", "Rechnungen und Angebote", "Einsätze", "Ausgaben", "Leistungen", "Unterlagen", "Zuletzt geöffnet"].includes(hit.group)) return;
  const entry = { group: "Zuletzt geöffnet", label: hit.label, sub: hit.sub, href: hit.href };
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([entry, ...readRecent().filter((h) => h.href !== hit.href)].slice(0, 6)));
  } catch {
    // Privater Modus ohne Speicher: dann eben ohne Verlauf
  }
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/**
 * Befehlssuche (Strg/⌘ K): findet Kunden, Rechnungen und Angebote (auch nach Betrag), Einsätze (Kennzeichen, Ort),
 * Ausgaben, Leistungen, Unterlagen, Seiten und Einstellungen, dazu Aktionen wie „Rechnung für …“.
 * Combobox nach WAI-ARIA: Pfeiltasten wählen, Enter öffnet, Esc schließt. Dazu die übrigen Tastenkürzel (/, N, Strg+Enter, ?).
 */
export function CommandSearch() {
  const router = useRouter();
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; hits: Hit[] }>({ q: "", hits: [] });
  const [recent, setRecent] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const seq = useRef(0);

  // Öffnen und Schließen über den nativen Dialog (Fokus bleibt drin, Esc schließt)
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      setRecent(readRecent());
      d.showModal();
      input.current?.select();
    }
    if (!open && d.open) d.close();
  }, [open]);

  // Server-Suche, 120 ms entprellt; nur die Antwort auf die letzte Eingabe zählt
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const hits = await search(q).catch(() => []);
      if (n === seq.current) setFound({ q, hits });
    }, 120);
    return () => clearTimeout(t);
  }, [query]);

  // Tastenkürzel für die ganze App
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (mod && e.key === "Enter") {
        const form = (e.target as HTMLElement | null)?.closest?.("form");
        if (form) { e.preventDefault(); form.requestSubmit(); }
        return;
      }
      if (mod || e.altKey || isTyping(e.target) || document.querySelector("dialog[open]")) return;
      if (e.key === "?") {
        e.preventDefault();
        help.current?.showModal();
      } else if (e.key === "/") {
        e.preventDefault();
        const field = document.querySelector<HTMLInputElement>("main [role=search] input, main input[type=search]");
        if (field) field.focus(); else setOpen(true);
      } else if (e.key === "n" || e.key === "N") {
        const neu = locate(window.location.pathname)?.tab.neu;
        if (neu) { e.preventDefault(); router.push(neu); }
      }
    };
    const onOpen = () => setOpen(true);
    const onHelp = () => help.current?.showModal();
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener(HELP_EVENT, onHelp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener(HELP_EVENT, onHelp);
    };
  }, [router]);

  // Nach einem Seitenwechsel ist die Suche zu
  useEffect(() => setOpen(false), [path]);

  const q = query.trim();
  const groups = useMemo(() => {
    let hits: Hit[];
    if (q.length < 2) {
      hits = [...recent, ...CAPTURE.map((c) => ({ group: "Aktionen", label: c.label, sub: c.sub, href: c.href }))];
    } else {
      const f = fold(q);
      const match = (h: Hit) => fold(`${h.label} ${h.sub ?? ""}`).includes(f);
      const server = found.q === q ? found.hits : [];
      const lastMonth = addMonths(todayLocal().slice(0, 7), -1);
      const actions: Hit[] = [
        ...server.filter((h) => h.kunde).slice(0, 2).map((h) => ({ group: "Aktionen", label: `Rechnung für ${h.label}`, sub: "Entwurf mit diesem Kunden", href: `/rechnungen/neu?kunde=${h.kunde}` })),
        ...CAPTURE.map((c) => ({ group: "Aktionen", label: c.label, sub: c.sub, href: c.href })).filter(match),
        ...[{ group: "Aktionen", label: `Monatsabschluss ${monthTitle(lastMonth)}`, sub: "Belege, Zuordnungen, Abrechnungen prüfen", href: `/buchhaltung/monatsabschluss?monat=${lastMonth}` }].filter(match),
      ];
      hits = [...actions, ...server, ...PAGES.filter(match)];
    }
    const by = new Map<string, Hit[]>();
    for (const h of hits) {
      const list = by.get(h.group) ?? [];
      if (list.length < 5 && !list.some((x) => x.href === h.href)) by.set(h.group, [...list, h]);
    }
    return GROUP_ORDER.filter((g) => by.has(g)).map((g) => ({ name: g, hits: by.get(g)! }));
  }, [q, found, recent]);

  const flat = groups.flatMap((g) => g.hits);
  const current = Math.min(active, Math.max(0, flat.length - 1));
  const waiting = q.length >= 2 && found.q !== q;

  const go = (hit: Hit) => {
    remember(hit);
    setOpen(false);
    router.push(hit.href);
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!flat.length) return;
      const next = (current + (e.key === "ArrowDown" ? 1 : -1) + flat.length) % flat.length;
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && flat[current]) {
      e.preventDefault();
      go(flat[current]);
    }
  };

  let i = -1;
  return (
    <>
      <dialog ref={dialog} aria-label="Suchen" onClose={() => { setOpen(false); setQuery(""); setActive(0); }}
        onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        className="mx-auto mt-[max(1rem,10vh)] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl bg-surface-raised p-0 text-fg shadow-raised opacity-0 transition-[opacity,scale,overlay,display] transition-discrete duration-(--dur-fast) ease-out open:opacity-100 starting:open:scale-[0.98] starting:open:opacity-0 backdrop:bg-black/25">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <IconSearch width={20} height={20} className="shrink-0 text-muted" />
          <input ref={input} value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onInputKey}
            role="combobox" aria-expanded={flat.length > 0} aria-controls={listId} aria-autocomplete="list"
            aria-activedescendant={flat.length ? `${listId}-${current}` : undefined} aria-label="Suchen oder Befehl"
            placeholder="Suchen oder Befehl …" autoComplete="off" spellCheck={false} enterKeyHint="go"
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-neutral-500" />
          <kbd className="font-sans hidden rounded-md border border-line px-1.5 py-0.5 text-xs text-muted sm:block">Esc</kbd>
        </div>
        <div id={listId} role="listbox" aria-label="Ergebnisse" className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain p-2">
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name} className="pb-1">
              <p aria-hidden="true" className="eyebrow px-3 pb-1 pt-2 text-muted">{g.name}</p>
              {g.hits.map((h) => {
                i += 1;
                const n = i;
                return (
                  <div key={`${g.name}-${h.href}`} id={`${listId}-${n}`} role="option" aria-selected={n === current}
                    onMouseMove={() => n !== current && setActive(n)} onClick={() => go(h)}
                    className={`cursor-pointer rounded-md px-3 py-2 ${n === current ? "bg-neutral-100" : ""}`}>
                    <span className="block truncate text-sm font-medium">{h.label}</span>
                    {h.sub && <span className={`block truncate text-xs ${n === current ? "text-neutral-700" : "text-neutral-600"}`}>{h.sub}</span>}
                  </div>
                );
              })}
            </div>
          ))}
          {q.length >= 2 && !waiting && flat.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-neutral-600">Nichts gefunden für „{q}“.</p>
          )}
          {waiting && flat.length === 0 && <p className="px-3 py-6 text-center text-sm text-neutral-600">Sucht …</p>}
        </div>
        <p className="hidden border-t border-line px-4 py-2 text-xs text-muted sm:block">↑ ↓ wählen · Enter öffnen · ? alle Tastenkürzel</p>
      </dialog>

      <dialog ref={help} aria-labelledby={`${listId}-kuerzel`} onClick={(e) => { if (e.target === e.currentTarget) help.current?.close(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-surface-raised p-0 text-fg shadow-raised backdrop:bg-black/25">
        <div className="p-5">
          <h2 id={`${listId}-kuerzel`} className="text-[1.0625rem] font-semibold">Tastenkürzel</h2>
          <dl className="mt-3 divide-y divide-line text-sm">
            {[
              ["Strg K oder ⌘ K", "Suchen und Befehle"],
              ["/", "In der aktuellen Liste suchen"],
              ["N", "Neu im aktuellen Bereich (Rechnung, Beleg, Kunde …)"],
              ["Strg Enter oder ⌘ Enter", "Formular speichern"],
              ["Esc", "Sheet, Menü oder Suche schließen"],
              ["?", "Diese Übersicht"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 py-2">
                <dt><kbd className="font-sans whitespace-nowrap rounded-md border border-line px-1.5 py-0.5 text-xs font-medium">{k}</kbd></dt>
                <dd className="text-right text-neutral-700">{v}</dd>
              </div>
            ))}
          </dl>
          <form method="dialog" className="mt-4 text-right"><button className="btn-secondary">Schließen</button></form>
        </div>
      </dialog>
    </>
  );
}

/** Suchfeld der Seitenleiste: sieht aus wie ein Feld, öffnet die Befehlssuche. */
export function SearchButton({ compact }: { compact?: boolean }) {
  const [mac, setMac] = useState<boolean | null>(null);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)), []);
  const keys = mac === null ? "" : mac ? "⌘K" : "Strg K";
  if (compact) {
    return (
      <button type="button" onClick={openSearch}
        className="group relative grid size-11 place-items-center rounded-lg text-neutral-700 transition-colors duration-(--dur-fast) hover:bg-neutral-100 hover:text-fg">
        <IconSearch width={21} height={21} />
        <span className="pointer-events-none absolute left-full top-1/2 z-40 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md bg-fg px-2 py-1 text-xs font-medium text-surface opacity-0 shadow-sm transition-opacity duration-(--dur-fast) group-hover:opacity-100 group-hover:delay-150 group-focus-visible:opacity-100">
          Suchen{keys && ` (${keys})`}
        </span>
      </button>
    );
  }
  return (
    <button type="button" onClick={openSearch}
      className="flex w-full items-center gap-2 rounded-md bg-neutral-100 px-3 py-2 text-left text-sm text-neutral-700 transition-colors duration-(--dur-fast) hover:bg-neutral-200/70">
      <IconSearch width={17} height={17} />
      <span className="flex-1">Suchen …</span>
      {keys && <kbd className="font-sans rounded border border-neutral-300 bg-surface px-1 text-[11px] font-medium text-neutral-600">{keys}</kbd>}
    </button>
  );
}
