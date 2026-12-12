"use client";
import Link from "next/link";
import { type ComponentType, type KeyboardEvent, type ReactNode, type SVGProps, useEffect, useId, useRef, useState } from "react";

type MenuBase = {
  label: string;
  sub?: string;
  /** Kurzer Wert rechts, z. B. ein Datum */
  hint?: string;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** Farbe der Icon-Kachel, z. B. bg-tint-blue */
  tint?: string;
};
/** Eintrag, der zu einer Seite führt */
export type MenuLink = MenuBase & {
  href: string;
  /** Datei (PDF, CSV) in eigenem Fenster öffnen statt als Seite */
  file?: boolean;
  onSelect?: never;
};
/** Eintrag, der etwas auf der Seite auslöst */
export type MenuAction = MenuBase & { onSelect: () => void; href?: never; file?: never };
export type MenuItem = MenuLink | MenuAction;

const PLACE = {
  "below-end": "right-0 top-full mt-1.5 origin-top-right",
  "below-start": "left-0 top-full mt-1.5 origin-top-left",
  "right-start": "left-full top-0 ml-2 origin-top-left",
} as const;

/**
 * Aufklappmenü nach dem Muster „Menü-Knopf“ (WAI-ARIA): Pfeiltasten, Pos1/Ende, Esc schließt und gibt den Fokus
 * an den Knopf zurück, Klick daneben oder Tab schließt. Für das „…“-Menü im Seitenkopf und „Erfassen“ in der Seitenleiste.
 */
export function Menu({ items, label, children, className = "btn-secondary", place = "below-end", wide }: {
  items: MenuItem[];
  /** Name des Knopfs für Screenreader, wenn er nur ein Icon zeigt */
  label?: string;
  children: ReactNode;
  className?: string;
  place?: keyof typeof PLACE;
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const entries = () => Array.from(list.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);

  useEffect(() => {
    if (!open) return;
    entries()[0]?.focus();
    const outside = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const onKey = (e: KeyboardEvent) => {
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { e.preventDefault(); all[(i + all.length) % all.length]?.focus(); };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); button.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };

  const close = () => setOpen(false);

  return (
    <div ref={wrap} className="relative" onKeyDown={open ? onKey : undefined}>
      <button ref={button} type="button" className={className} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}>
        {children}
      </button>
      {open && (
        <div ref={list} id={id} role="menu" aria-label={label}
          className={`absolute z-40 ${PLACE[place]} ${wide ? "w-72" : "min-w-52"} rounded-lg bg-surface-raised p-1 shadow-raised transition-[opacity,scale] duration-(--dur-fast) ease-out starting:scale-95 starting:opacity-0`}>
          {items.map(({ label: text, href, onSelect, hint, file, sub, icon: Icon, tint }) => {
            const cls = "group flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-fg outline-none hover:bg-neutral-100 focus-visible:bg-neutral-100";
            const body = (
              <>
                {Icon && <span className={`grid size-7 shrink-0 place-items-center rounded-[8px] text-white ${tint ?? "bg-tint-gray"}`}><Icon width={16} height={16} strokeWidth={2} /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block whitespace-nowrap font-medium">{text}</span>
                  {sub && <span className="block text-xs text-muted group-hover:text-neutral-700 group-focus-visible:text-neutral-700">{sub}</span>}
                </span>
                {hint && <span className="shrink-0 text-xs tabular-nums text-muted group-hover:text-neutral-700 group-focus-visible:text-neutral-700">{hint}</span>}
              </>
            );
            if (!href) return <button key={text} type="button" role="menuitem" tabIndex={-1} className={cls} onClick={() => { close(); onSelect?.(); }}>{body}</button>;
            return file
              ? <a key={text} role="menuitem" tabIndex={-1} href={href} target="_blank" rel="noopener" className={cls} onClick={close}>{body}</a>
              : <Link key={text} role="menuitem" tabIndex={-1} href={href} className={cls} onClick={close}>{body}</Link>;
          })}
        </div>
      )}
    </div>
  );
}
