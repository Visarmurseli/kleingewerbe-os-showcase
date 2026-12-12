import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { Logo } from "./logo";
import { Callout } from "./states";

/** Rahmen für Anmelden, Registrieren und die Einrichtung: Zeichen oben, darunter eine schwebende Karte. */
export function Card({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center px-4 pb-16 pt-14 sm:pt-20">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 bg-[radial-gradient(60%_100%_at_50%_0%,var(--color-accent-100),transparent)] opacity-80" />
      <Logo width={48} height={48} className="drop-shadow-sm" />
      <p className="mt-3 text-sm font-medium text-muted">Kleingewerbe OS</p>
      <div className={`card mt-7 w-full p-7 shadow-raised ${wide ? "max-w-lg" : "max-w-sm"}`}>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <div className="mt-1">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="mt-4 block text-sm">
      <span className="font-medium text-neutral-600">{label}</span>
      <input
        {...props}
        className="mt-1.5 block w-full rounded-md border border-neutral-300 bg-surface px-3 py-2.5 shadow-sm transition-[border-color,box-shadow] focus:border-focus focus:outline-none focus:ring-4 focus:ring-focus/15"
      />
    </label>
  );
}

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className="btn-primary mt-6 w-full" />;
}

export function ErrorText({ children }: { children?: string | null }) {
  return children ? <Callout tone="danger" role="alert" className="mt-3">{children}</Callout> : null;
}
