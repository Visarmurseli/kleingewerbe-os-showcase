"use client";
import { useActionState } from "react";
import { FocusFirstError } from "@/components/focus-first-error";
import { Input, Panel, PrimaryButton, Select } from "@/components/form";
import type { FormState } from "@/lib/form";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function AiForm({ action, values, keyHint, models }: {
  action: Action; values: Record<string, string>; keyHint: string | null; models: { value: string; label: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const e = state?.fieldErrors ?? {};
  const v = state?.values ?? values;
  return (
    <form key={JSON.stringify(state?.values ?? null)} action={formAction} className="space-y-4">
      <FocusFirstError state={state} />
      <Panel title="KI-Erkennung (optional)">
        <div className="space-y-3 text-sm">
          <label className="flex items-start gap-2">
            <input type="checkbox" name="enabled" defaultChecked={v.enabled === "on"} className="mt-0.5" />
            <span>
              KI-Erkennung einschalten
              <span className="block text-xs text-muted">Belegfotos, PDFs und Tachofotos aus dem Übergabeprotokoll gehen dann zur Erkennung an Anthropic (USA). Kundendaten aus der App gehen nicht mit.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 pl-6">
            <input type="checkbox" name="ordersEnabled" defaultChecked={v.ordersEnabled === "on"} className="mt-0.5" />
            <span>
              Auch Auftragsmails per KI lesen
              <span className="block text-xs text-muted">Für „Auftrag aus E-Mail übernehmen“ bei neuen Einsätzen. Dabei gehen Namen und Adressen aus dem Auftrag mit. Ohne Haken liest die App Aufträge mit festen Regeln.</span>
            </span>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Modell" name="model" defaultValue={v.model ?? "claude-haiku-5-5"}>
              {models.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </Select>
            <Input label={keyHint ? `API-Schlüssel (gespeichert: …${keyHint}, leer lassen = unverändert)` : "API-Schlüssel"} name="apiKey" type="password"
              autoComplete="off" placeholder="sk-ant-…" error={e.apiKey} />
          </div>
          <p className="text-xs text-muted">Der Schlüssel wird verschlüsselt gespeichert und nie wieder angezeigt. Beim Einschalten prüft die App ihn, das kostet nichts.</p>
        </div>
      </Panel>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="text-sm text-green-700">{state.message ?? "Gespeichert."}</p>}
      <PrimaryButton disabled={pending}>{pending ? "Prüfe Schlüssel …" : "Speichern"}</PrimaryButton>
    </form>
  );
}
