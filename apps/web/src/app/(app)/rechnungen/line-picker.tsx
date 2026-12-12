"use client";
import { formatEuro } from "@kos/core";
import { type KeyboardEvent, type Ref, useId, useState } from "react";
import { IconPlus } from "@/components/icons";

/** Ein Vorschlag in „Position hinzufügen“: offener Einsatz, Leistung aus der Preisliste oder Ausgabe zum Weiterberechnen. */
export type PickItem = { key: string; group: string; label: string; meta: string; cents: number; pick: () => void };

/**
 * „Position hinzufügen …“ als Combobox (WAI-ARIA, Listbox mit Gruppen): Tippen filtert, ↑ ↓ wählen, Enter übernimmt,
 * Esc schließt. Der letzte Eintrag legt immer eine freie Position an, mit dem getippten Text als Beschreibung.
 */
export function LinePicker({ items, onFree, inputRef }: { items: PickItem[]; onFree: (text: string) => void; inputRef: Ref<HTMLInputElement> }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((i) => `${i.label} ${i.meta}`.toLowerCase().includes(q)) : items;
  const free = { key: "frei", label: q ? `„${query.trim()}“ als freie Position` : "Freie Position", pick: () => onFree(query.trim()) };
  const all = [...shown, free];
  const at = Math.min(active, all.length - 1);

  const choose = (i: number) => {
    all[i]?.pick();
    setQuery("");
    setActive(0);
    setOpen(false);
  };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      setActive((at + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open) choose(at); else setOpen(true);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  let index = -1;
  const groups = [...new Set(shown.map((i) => i.group))];
  const option = (i: { key: string; label: string; meta?: string; cents?: number }, n: number) => (
    <li key={i.key} id={`${id}-${n}`} role="option" aria-selected={n === at}
      onMouseDown={(e) => e.preventDefault()} onClick={() => choose(n)} onMouseMove={() => setActive(n)}
      className={`flex cursor-default items-center gap-3 rounded-md px-3 py-2 text-sm ${n === at ? "bg-neutral-100" : ""}`}>
      {i.cents == null && <IconPlus width={14} height={14} className="shrink-0" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{i.label}</span>
        {i.meta && <span className="block truncate text-[13px] text-muted">{i.meta}</span>}
      </span>
      {i.cents != null && <span className="shrink-0 font-medium tabular-nums">{formatEuro(i.cents)}</span>}
    </li>
  );

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-md bg-neutral-100 px-3 transition-[box-shadow,background-color] focus-within:bg-surface focus-within:ring-4 focus-within:ring-focus/15 focus-within:outline focus-within:outline-1 focus-within:outline-focus">
        <IconPlus width={16} height={16} className="shrink-0 text-muted" aria-hidden="true" />
        <input ref={inputRef} type="text" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={open ? `${id}-${at}` : undefined} aria-label="Position hinzufügen"
          placeholder="Position hinzufügen …" autoComplete="off" enterKeyHint="done"
          value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={key}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none placeholder:text-muted" />
        <kbd className="hidden rounded border border-neutral-300 px-1.5 text-[11px] font-medium text-muted sm:inline">N</kbd>
      </div>
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label="Vorschläge"
          className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-96 origin-top overflow-y-auto rounded-xl bg-surface-raised p-1.5 shadow-raised transition-[opacity,scale] duration-(--dur-fast) ease-out starting:scale-95 starting:opacity-0">
          {groups.map((g) => (
            <li key={g} role="presentation">
              <p id={`${id}-g-${g}`} className="eyebrow px-3 pb-1 pt-2">{g}</p>
              <ul role="group" aria-labelledby={`${id}-g-${g}`}>
                {shown.filter((i) => i.group === g).map((i) => option(i, ++index))}
              </ul>
            </li>
          ))}
          <li role="presentation" className={shown.length ? "mt-1 border-t border-neutral-100 pt-1" : ""}>
            <ul role="group" aria-label="Frei">{option(free, ++index)}</ul>
          </li>
        </ul>
      )}
    </div>
  );
}
