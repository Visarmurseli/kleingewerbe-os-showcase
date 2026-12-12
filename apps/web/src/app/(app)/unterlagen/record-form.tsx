"use client";
import { guardFiles } from "@/components/file-guard";
import { RECORD_CATEGORIES, RECORD_CATEGORY_KEYS, type RecordCategory } from "@kos/core";
import { useActionState, useState } from "react";
import { Input, PrimaryButton, Select, Textarea } from "@/components/form";
import type { FormState } from "@/lib/form";
import { FocusFirstError } from "@/components/focus-first-error";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function RecordForm({ action, values, customers, withFiles, today, submitLabel }: {
  action: Action;
  values: Record<string, string>;
  customers: { id: string; name: string }[];
  withFiles?: boolean;
  today: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [clientError, setClientError] = useState<string | null>(null);
  const e = state?.fieldErrors ?? {};
  const v = state?.values ?? values;
  const [category, setCategory] = useState<RecordCategory>((v.category as RecordCategory) || "sonstiges");
  const [retention, setRetention] = useState(v.retention || "auto");

  return (
    <form onSubmit={(ev) => setClientError(guardFiles(ev))} key={JSON.stringify(state?.values ?? null)} action={formAction} className="grid gap-3 sm:grid-cols-6">
      <FocusFirstError state={state} />
      {withFiles && (
        <div className="sm:col-span-6">
          <label className="block text-sm">
            <span className="text-neutral-700">Dateien * (PDF, Fotos, Word, Excel, bis 25 MB je Datei)</span>
            <input type="file" name="files" multiple required
              accept="application/pdf,image/*,.xml,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt"
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border file:border-neutral-300 file:bg-surface file:px-3 file:py-1.5 file:text-sm" />
            {e.files && <span className="mt-1 block text-xs text-red-600">{e.files}</span>}
          </label>
        </div>
      )}
      <div className="sm:col-span-4">
        <Input label={withFiles ? "Titel (leer = Dateiname)" : "Titel *"} name="title" defaultValue={v.title ?? ""} error={e.title} required={!withFiles} placeholder="z. B. Gewerbeanmeldung Stadt Ludwigsburg" />
      </div>
      <div className="sm:col-span-2">
        <Input label="Datum des Dokuments *" type="date" name="documentDate" max={today} defaultValue={v.documentDate ?? today} error={e.documentDate} required />
      </div>
      <div className="sm:col-span-3">
        <Select label="Kategorie *" name="category" value={category} onChange={(ev) => setCategory(ev.target.value as RecordCategory)} error={e.category}>
          {RECORD_CATEGORY_KEYS.map((k) => <option key={k} value={k}>{RECORD_CATEGORIES[k].label}</option>)}
        </Select>
        <p className="mt-1 text-xs text-muted">{RECORD_CATEGORIES[category].hint}</p>
      </div>
      <div className="sm:col-span-3">
        <Select label="Kunde (optional)" name="customerId" defaultValue={v.customerId ?? ""}>
          <option value="">kein Kunde</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>
      <fieldset className="text-sm sm:col-span-6">
        <legend className="text-neutral-700">Aufbewahrung</legend>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
          {[["auto", "Gesetzliche Frist der Kategorie"], ["date", "Eigenes Datum"], ["forever", "Dauerhaft"], ["none", "Keine Frist"]].map(([val, label]) => (
            <label key={val} className="flex items-center gap-2">
              <input type="radio" name="retention" value={val} checked={retention === val} onChange={() => setRetention(val!)} /> {label}
            </label>
          ))}
        </div>
        {retention === "date" && (
          <div className="mt-2 max-w-48"><Input label="Aufbewahren bis" type="date" name="retainUntil" defaultValue={v.retainUntil ?? ""} error={e.retainUntil} /></div>
        )}
      </fieldset>
      <div className="sm:col-span-6"><Textarea label="Notiz" name="note" defaultValue={v.note ?? ""} error={e.note} rows={2} /></div>
      <div className="flex items-center gap-3 sm:col-span-6">
        <PrimaryButton disabled={pending}>{pending ? "Speichert …" : submitLabel}</PrimaryButton>
        {state?.error && <p className="text-sm text-danger">{state.error}</p>}
        {clientError && <p className="text-sm text-red-600">{clientError}</p>}
        {state?.ok && <p className="text-sm text-green-700">Gespeichert.</p>}
      </div>
    </form>
  );
}
