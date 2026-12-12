"use client";
import { guardFiles } from "@/components/file-guard";
import { EXPENSE_CATEGORIES } from "@kos/core";
import { useActionState, useState } from "react";
import { Input, PrimaryButton, Select } from "@/components/form";
import type { FormState } from "@/lib/form";
import { FocusFirstError } from "@/components/focus-first-error";

export function ImportForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [clientError, setClientError] = useState<string | null>(null);
  const e = state?.fieldErrors ?? {};
  return (
    <form onSubmit={(ev) => setClientError(guardFiles(ev))} action={formAction} className="grid gap-3">
      <FocusFirstError state={state} />
      <Input label="E-Rechnung (XRechnung-XML oder ZUGFeRD-PDF) *" type="file" name="file" accept=".xml,application/xml,text/xml,application/pdf" error={e.file} required />
      <Select label="Kategorie *" name="euerCategory" defaultValue={state?.values?.euerCategory ?? ""} error={e.euerCategory} required>
        <option value="" disabled>Kategorie wählen</option>
        {Object.entries(EXPENSE_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </Select>
      {state?.error && !e.file && <p className="text-sm text-danger">{state.error}</p>}
      {clientError && <p className="text-sm text-red-600">{clientError}</p>}
      <div><PrimaryButton disabled={pending}>{pending ? "Liest …" : "Einlesen"}</PrimaryButton></div>
    </form>
  );
}
