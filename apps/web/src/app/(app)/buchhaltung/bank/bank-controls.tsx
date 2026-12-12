"use client";
import { guardFiles } from "@/components/file-guard";
import { useActionState, useEffect, useState } from "react";
import { PrimaryButton, SecondaryButton } from "@/components/form";
import type { FormState } from "@/lib/form";

export function ImportForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [clientError, setClientError] = useState<string | null>(null);
  return (
    <form onSubmit={(ev) => setClientError(guardFiles(ev, 5 * 1024 * 1024))} action={formAction} className="space-y-3">
      <input type="file" name="file" accept=".csv,.txt,.xml,text/csv,application/xml,text/xml" required aria-label="Kontoauszug-Datei"
        className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-neutral-300 file:bg-surface file:px-3 file:py-1.5 file:text-sm" />
      <PrimaryButton disabled={pending}>{pending ? "Liest ein …" : "Umsätze einlesen"}</PrimaryButton>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {clientError && <p className="text-sm text-red-600">{clientError}</p>}
      {state?.message && <p className="text-sm text-green-700">{state.message}</p>}
    </form>
  );
}

export function StateButton({ action, label, primary }: { action: (s: FormState) => Promise<FormState>; label: string; primary?: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="inline-block">
      {primary ? <PrimaryButton disabled={pending}>{label}</PrimaryButton> : <SecondaryButton disabled={pending}>{label}</SecondaryButton>}
      {state?.error && <p className="mt-1 text-sm text-danger">{state.error}</p>}
      {state?.message && <p className="mt-1 text-sm text-green-700">{state.message}</p>}
    </form>
  );
}

export function AssignForm({ action, options }: { action: (s: FormState, f: FormData) => Promise<FormState>; options: { value: string; label: string }[] }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <select name="target" required defaultValue="" aria-label="Zuordnen zu" className="min-w-0 max-w-full flex-1 rounded-md border border-neutral-300 bg-surface px-2 py-1.5 text-sm">
        <option value="" disabled>Zuordnen zu …</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <SecondaryButton disabled={pending}>Zuordnen</SecondaryButton>
      {state?.error && <p className="w-full text-sm text-danger">{state.error}</p>}
    </form>
  );
}

/**
 * Leiste zum Ausblenden mehrerer Umsätze. Die Kästchen stehen in den Zeilen und gehören über das
 * form-Attribut zu diesem Formular (Formulare dürfen nicht verschachtelt werden).
 */
export function BulkHideBar({ action, formId }: { action: (s: FormState, f: FormData) => Promise<FormState>; formId: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${formId}"]`)];
    const update = () => setCount(boxes().filter((b) => b.checked).length);
    update();
    document.addEventListener("change", update);
    return () => document.removeEventListener("change", update);
  }, [formId, state]);
  const toggleAll = () => {
    const all = [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${formId}"]`)];
    const check = all.some((b) => !b.checked);
    for (const b of all) b.checked = check;
    setCount(check ? all.length : 0);
  };
  return (
    <form id={formId} action={formAction} className="flex flex-wrap items-center gap-2 text-sm">
      <SecondaryButton type="button" onClick={toggleAll}>Alle auf dieser Seite markieren</SecondaryButton>
      <SecondaryButton disabled={pending || count === 0}>
        {pending ? "Blendet aus …" : count > 0 ? `${count} markierte ausblenden` : "Markierte ausblenden"}
      </SecondaryButton>
      <span className="text-muted">für private oder nicht geschäftliche Umsätze</span>
      {state?.error && <p className="w-full text-danger">{state.error}</p>}
      {state?.message && <p className="w-full text-green-700">{state.message}</p>}
    </form>
  );
}
