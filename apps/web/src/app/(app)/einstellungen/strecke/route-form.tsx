"use client";
import { useActionState } from "react";
import { FocusFirstError } from "@/components/focus-first-error";
import { Input, Panel, PrimaryButton } from "@/components/form";
import type { FormState } from "@/lib/form";

export function RouteKeyForm({ action, keyHint }: { action: (s: FormState, f: FormData) => Promise<FormState>; keyHint: string | null }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="space-y-4">
      <FocusFirstError state={state} />
      <Panel title="Schlüssel von openrouteservice">
        <Input label={keyHint ? `Neuer Schlüssel (gespeichert: …${keyHint})` : "Schlüssel"} name="apiKey" type="password"
          autoComplete="off" error={state?.fieldErrors?.apiKey} />
        <p className="mt-2 text-xs text-muted">Der Schlüssel wird verschlüsselt gespeichert und nie wieder angezeigt. Beim Speichern prüft die App ihn mit einer Ortssuche.</p>
      </Panel>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="text-sm text-green-700">{state.message ?? "Gespeichert."}</p>}
      <PrimaryButton disabled={pending}>{pending ? "Prüfe Schlüssel …" : "Prüfen und speichern"}</PrimaryButton>
    </form>
  );
}
