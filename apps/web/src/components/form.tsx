import Link from "next/link";
import { IconChevronLeft } from "./icons";
import { BACK } from "./motion";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

const inputClass =
  "mt-1.5 block w-full rounded-md border border-neutral-300 bg-surface px-3 py-2 text-sm shadow-sm transition-[border-color,box-shadow] placeholder:text-neutral-400 focus:border-focus focus:outline-none focus:ring-4 focus:ring-focus/15 aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-4 aria-[invalid=true]:ring-red-500/10";

function Wrap({ label, error, hint, badge, children }: { label: string; error?: string; hint?: ReactNode; badge?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-neutral-600">{label}</span>
      {badge && <span className="ml-1.5 rounded bg-neutral-100 px-1.5 py-px align-[1px] text-[11px] font-medium text-neutral-700">{badge}</span>}
      {children}
      {error ? <span data-field-error className="mt-1 block text-xs text-red-600">{error}</span> : hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

/** badge: kurzer Vermerk hinter dem Label, z. B. „erkannt“ für Werte aus der Belegerkennung */
export function Input({ label, error, hint, badge, ...props }: { label: string; error?: string; hint?: ReactNode; badge?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Wrap label={label} error={error} hint={hint} badge={badge}>
      <input {...props} className={inputClass} aria-invalid={error ? true : undefined} />
    </Wrap>
  );
}

export function Select({ label, error, hint, badge, children, ...props }: { label: string; error?: string; hint?: ReactNode; badge?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Wrap label={label} error={error} hint={hint} badge={badge}>
      <select {...props} className={inputClass} aria-invalid={error ? true : undefined}>
        {children}
      </select>
    </Wrap>
  );
}

export function Textarea({ label, error, ...props }: { label: string; error?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Wrap label={label} error={error}>
      <textarea {...props} className={inputClass} rows={props.rows ?? 3} aria-invalid={error ? true : undefined} />
    </Wrap>
  );
}

/** Knopf-Stile, auch für den SubmitButton (Client) */
export const buttonClass = {
  primary: "btn-primary",
  secondary: "btn-secondary",
  small: "btn-small",
} as const;

export function PrimaryButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className={buttonClass.primary}>
      {children}
    </button>
  );
}

export function SecondaryButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className={buttonClass.secondary}>
      {children}
    </button>
  );
}

/**
 * Knopf als Link. file: PDFs und andere Dateien in einem eigenen Fenster öffnen. Als App vom Home-Bildschirm
 * gäbe es sonst keinen Weg zurück, weil die Safari-Leiste fehlt.
 */
export function LinkButton({ href, children, primary, file }: { href: string; children: ReactNode; primary?: boolean; file?: boolean }) {
  const className = primary ? "btn-primary" : "btn-secondary";
  if (file) return <a href={href} target="_blank" rel="noopener" className={className}>{children}</a>;
  return (
    <Link
      href={href}
      className={className}
    >
      {children}
    </Link>
  );
}

export function Panel({ title, action, children, id }: { title: string; action?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="card scroll-mt-20">
      <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-4">
        <h2 className="text-[1.0625rem] font-semibold">{title}</h2>
        {action}
      </div>
      <div className="px-5 pb-5 pt-3">{children}</div>
    </section>
  );
}

/**
 * "‹ Rechnungen": Weg zurück zur Liste, oberhalb der Überschrift.
 * Zurück-Link über der Überschrift. Der feste Abstand mb-3 setzt sich auch in space-y-Containern durch
 * (Tailwind 4 setzt deren Abstand mit :where, also ohne Gewicht); negative Ränder ließen ihn die Überschrift überlappen.
 */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <p className="mb-3 text-sm print:hidden">
      <Link href={href} transitionTypes={BACK} className="group inline-flex items-center gap-0.5 font-medium text-accent-text hover:text-accent-hover">
        <IconChevronLeft width={18} height={18} className="-ml-1 transition-transform group-hover:-translate-x-0.5" /> {children}
      </Link>
    </p>
  );
}
