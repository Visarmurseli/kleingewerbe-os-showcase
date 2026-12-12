"use client";
import { guardFiles } from "@/components/file-guard";
import { useActionState, useState } from "react";
import { SecondaryButton } from "@/components/form";
import type { FormState } from "@/lib/form";

export function AddFilesForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [clientError, setClientError] = useState<string | null>(null);
  return (
    <form onSubmit={(ev) => setClientError(guardFiles(ev))} key={state?.ok ?? 0} action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="file" name="files" multiple required accept="application/pdf,image/*,.xml,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt"
        className="min-w-0 flex-1 text-sm file:mr-3 file:rounded-md file:border file:border-neutral-300 file:bg-surface file:px-3 file:py-1.5 file:text-sm" />
      <SecondaryButton disabled={pending}>{pending ? "Lädt …" : "Dateien hinzufügen"}</SecondaryButton>
      {state?.error && <p className="w-full text-sm text-danger">{state.error}</p>}
      {clientError && <p className="text-sm text-red-600 w-full">{clientError}</p>}
    </form>
  );
}
