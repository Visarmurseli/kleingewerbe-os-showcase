"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, use } from "react";
import { SETTINGS_GROUPS } from "@/lib/areas";
import type { SettingState } from "@/lib/settings-status";
import { BackLink } from "./form";
import { IconCheck, IconChevronRight } from "./icons";
import { FORWARD } from "./motion";
import { StatusPill } from "./states";

const Status = createContext<Record<string, SettingState>>({});

/**
 * Rahmen der Einstellungen (Konzept v3, E2): auf /einstellungen nur die Seite (die gruppierte Liste),
 * auf einer Unterseite am Desktop die Liste links und der Inhalt rechts, auf dem iPhone ein Zurück-Link zur Liste.
 */
export function SettingsFrame({ status, children }: { status: Record<string, SettingState>; children: ReactNode }) {
  const path = usePathname();
  if (path === "/einstellungen") return <Status value={status}>{children}</Status>;
  return (
    <Status value={status}>
      <div className="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="max-lg:hidden">
          <div className="sticky top-0 py-6 pl-6">
            <SettingsList compact />
          </div>
        </aside>
        <div className="min-w-0">
          <div className="px-6 pt-5 lg:hidden"><BackLink href="/einstellungen">Einstellungen</BackLink></div>
          {children}
        </div>
      </div>
    </Status>
  );
}

function State({ s }: { s?: SettingState }) {
  if (!s) return null;
  if (s.tone === "warning" || s.tone === "danger") return <StatusPill tone={s.tone}>{s.text}</StatusPill>;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm text-muted">
      {s.tone === "success" && <IconCheck width={15} height={15} strokeWidth={2.2} className="text-success" />}
      {s.text}
    </span>
  );
}

/** Gruppierte Liste im iOS-Stil: Icon-Kachel, Name, Zustand. compact: schmal für die Spalte links (ohne Erklärung). */
export function SettingsList({ compact = false }: { compact?: boolean }) {
  const path = usePathname();
  const status = use(Status);
  return (
    <nav aria-label="Einstellungen" className={compact ? "space-y-5" : "space-y-7"}>
      {SETTINGS_GROUPS.map((g) => (
        <section key={g.label} aria-labelledby={`einst-${g.label}`}>
          <h2 id={`einst-${g.label}`} className={`eyebrow ${compact ? "mb-1.5 px-3" : "mb-2 px-4"}`}>{g.label}</h2>
          <ul className={compact ? "space-y-0.5" : "card divide-y divide-line overflow-hidden"}>
            {g.items.map((it) => {
              const active = path === it.href || path.startsWith(`${it.href}/`);
              const s = status[it.key];
              return (
                <li key={it.href}>
                  <Link href={it.href} aria-current={active ? "page" : undefined} transitionTypes={compact ? undefined : FORWARD}
                    className={compact
                      ? `flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm transition-colors duration-(--dur-fast) ${active ? "bg-surface font-medium shadow-card" : "hover:bg-neutral-100"}`
                      : "flex items-center gap-3 px-4 py-3 transition-colors duration-(--dur-fast) hover:bg-neutral-50"}>
                    <span className={`grid shrink-0 place-items-center text-white ${it.tint} ${compact ? "size-6 rounded-[7px]" : "size-8 rounded-[9px]"}`}>
                      <it.icon width={compact ? 15 : 18} height={compact ? 15 : 18} strokeWidth={2} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block ${compact ? "truncate" : "text-[15px] font-medium"}`}>{it.label}</span>
                      {!compact && <span className="block truncate text-xs text-muted max-sm:hidden">{it.hint}</span>}
                    </span>
                    {compact
                      ? s && s.tone !== "success" && s.tone !== "neutral" && <span className={`size-2 shrink-0 rounded-full ${s.tone === "danger" ? "bg-danger" : "bg-warning"}`} title={s.text} aria-label={s.text} role="img" />
                      : <State s={s} />}
                    {!compact && <IconChevronRight width={16} height={16} className="shrink-0 text-neutral-400" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}

