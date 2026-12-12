"use client";
import { RECURRING_INTERVALS, recurringPeriod } from "@kos/core";
import { useActionState, useState } from "react";
import { FocusFirstError } from "@/components/focus-first-error";
import { Input, PrimaryButton, Select } from "@/components/form";
import type { FormState } from "@/lib/form";
import { Callout } from "@/components/states";

const de = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : "");

/** Formular für ein Abo: neu aus einer Rechnung oder zum Ändern. Zeigt, für welchen Zeitraum die erste Rechnung entsteht. */
export function RecurringForm({ action, values, submitLabel }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; values: Record<string, string>; submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const e = state?.fieldErrors ?? {};
  const [v, setV] = useState<Record<string, string>>(state?.values ?? values);
  const set = (k: string) => (ev: { target: { value: string } }) => setV((o) => ({ ...o, [k]: ev.target.value }));
  const months = Number(v.intervalMonths);
  const period = /^\d{4}-\d{2}-\d{2}$/.test(v.nextDate ?? "") && months
    ? recurringPeriod(v.nextDate!, months, v.nextDate!, v.inAdvance === "voraus")
    : null;

  return (
    <form action={formAction} className="space-y-3">
      <FocusFirstError state={state} />
      <div className="grid gap-3 sm:grid-cols-6">
        <div className="sm:col-span-6"><Input label="Bezeichnung (nur für dich)" name="title" value={v.title ?? ""} onChange={set("title")} error={e.title} required /></div>
        <div className="sm:col-span-2">
          <Select label="Wie oft" name="intervalMonths" value={v.intervalMonths ?? "1"} onChange={set("intervalMonths")} error={e.intervalMonths}>
            {Object.entries(RECURRING_INTERVALS).map(([n, label]) => <option key={n} value={n}>{label}</option>)}
          </Select>
        </div>
        <div className="sm:col-span-2"><Input label="Nächster Stichtag" name="nextDate" type="date" value={v.nextDate ?? ""} onChange={set("nextDate")} error={e.nextDate} required /></div>
        <div className="sm:col-span-2"><Input label="Endet am (optional)" name="endDate" type="date" value={v.endDate ?? ""} onChange={set("endDate")} error={e.endDate} /></div>
      </div>
      <fieldset className="text-sm">
        <legend className="text-neutral-700">Abgerechnet wird</legend>
        <label className="mt-1 flex items-center gap-2">
          <input type="radio" name="inAdvance" value="nachhinein" checked={v.inAdvance !== "voraus"} onChange={set("inAdvance")} /> der Zeitraum davor (im Nachhinein)
        </label>
        <label className="mt-1 flex items-center gap-2">
          <input type="radio" name="inAdvance" value="voraus" checked={v.inAdvance === "voraus"} onChange={set("inAdvance")} /> der kommende Zeitraum (im Voraus)
        </label>
      </fieldset>
      {period && (
        <Callout tone="neutral">
          Am {de(v.nextDate!)} entsteht ein Rechnungsentwurf für den Leistungszeitraum {de(period.from)} bis {de(period.to)}. Du prüfst ihn und schickst ihn ab.
        </Callout>
      )}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="text-sm text-green-700">Gespeichert.</p>}
      <PrimaryButton disabled={pending}>{pending ? "Speichern …" : submitLabel}</PrimaryButton>
    </form>
  );
}
