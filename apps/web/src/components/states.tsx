import type { ReactNode } from "react";
import { IconAlert, IconCheck } from "./icons";

/*
 * Zustände in Klar: Status, Hinweis, leere Liste, Laden.
 * Status steht immer als Wort plus Farbe, nie als Farbe allein.
 */

const PILL = {
  neutral: "bg-neutral-100 text-neutral-700",
  success: "bg-green-100 text-green-800",
  warning: "bg-amber-100 text-amber-800",
  danger: "bg-red-100 text-red-800",
} as const;

export type Tone = keyof typeof PILL;

export function StatusPill({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${PILL[tone]} ${className}`}>
      {children}
    </span>
  );
}

const CALLOUT = {
  neutral: "bg-neutral-100 text-neutral-800",
  success: "bg-green-50 text-green-900",
  warning: "bg-amber-50 text-amber-900",
  danger: "bg-red-50 text-red-900",
} as const;

/** Hinweis im Inhalt: Erfolg nach einer Aktion, Warnung, Fehler. Inhalt frei, z. B. Text links und Knopf rechts. */
export function Callout({ tone = "neutral", title, role, className = "", children }: {
  tone?: Tone;
  title?: ReactNode;
  role?: "status" | "alert";
  className?: string;
  children?: ReactNode;
}) {
  const Icon = tone === "success" ? IconCheck : tone === "neutral" ? null : IconAlert;
  return (
    <div role={role} className={`flex items-start gap-2.5 rounded-lg px-4 py-3 text-sm ${CALLOUT[tone]} ${className}`}>
      {Icon && <Icon width={16} height={16} aria-hidden="true" className="mt-0.5 shrink-0" />}
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={title ? "mt-1 space-y-1" : "space-y-1"}>{children}</div>}
      </div>
    </div>
  );
}

/** Leere Liste: sagt, was fehlt, und bietet den nächsten Schritt an. */
export function EmptyState({ title, action, className = "", children }: { title: ReactNode; action?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <div className={`flex flex-col items-center rounded-xl border border-dashed border-neutral-300 px-6 py-10 text-center ${className}`}>
      <p className="font-medium">{title}</p>
      {children && <p className="mt-1 max-w-md text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Platzhalter in Form des Inhalts, solange eine Seite lädt. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-neutral-200/70 ${className}`} />;
}
