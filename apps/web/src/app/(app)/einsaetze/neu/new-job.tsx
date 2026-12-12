"use client";
import { useState } from "react";
import { Panel, PrimaryButton, SecondaryButton, Textarea } from "@/components/form";
import type { FormState } from "@/lib/form";
import type { FormOptions } from "@/lib/options";
import { JobForm } from "../job-form";
import { type OrderImportResult, readOrderAction } from "../order-import";
import { Callout } from "@/components/states";

/**
 * Einsatz erfassen mit „Auftrag aus E-Mail übernehmen“: Text der Mail einfügen oder Auftrags-PDF wählen,
 * die App füllt Kunde, Termin, Abhol- und Zielort, Kennzeichen und Preis vor.
 */
export function NewJob({ action, options, defaults, formKey, ku, allowImport, importOpen = false }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  options: FormOptions;
  defaults: Record<string, string>;
  formKey: string;
  ku: boolean;
  allowImport: boolean;
  /** Feld für die Auftragsmail gleich offen („Auftrag aus Text“ in Erfassen) */
  importOpen?: boolean;
}) {
  const [open, setOpen] = useState(importOpen);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<OrderImportResult | null>(null);
  const [imported, setImported] = useState<{ values: Record<string, string>; n: number } | null>(null);

  const read = async (form: FormData) => {
    setPending(true);
    let r: OrderImportResult;
    try {
      r = await readOrderAction(form);
    } catch {
      r = { error: "Der Auftrag konnte gerade nicht gelesen werden." };
    }
    setPending(false);
    setResult(r);
    if ("values" in r) {
      setImported((old) => ({ values: r.values, n: (old?.n ?? 0) + 1 }));
      setOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      {allowImport && (open ? (
        <Panel title="Auftrag aus E-Mail übernehmen">
          <form action={read} className="space-y-3">
            <Textarea label="Text der Auftragsmail" name="text" rows={8} placeholder="Mail öffnen, alles markieren, kopieren und hier einfügen." />
            <label className="block text-sm">
              <span className="text-neutral-700">oder Auftrag als PDF</span>
              <input type="file" name="file" accept="application/pdf" className="mt-1 block text-sm" />
            </label>
            <div className="flex flex-wrap gap-2">
              <PrimaryButton disabled={pending}>{pending ? "Liest …" : "Auslesen"}</PrimaryButton>
              <SecondaryButton type="button" onClick={() => setOpen(false)}>Abbrechen</SecondaryButton>
            </div>
            {result && "error" in result && <p className="text-sm text-red-600">{result.error}</p>}
          </form>
        </Panel>
      ) : (
        <button type="button" onClick={() => { setOpen(true); setResult(null); }} className="text-sm link">
          Auftrag aus E-Mail übernehmen (Text einfügen oder PDF)
        </button>
      ))}
      {result && "values" in result && !open && (
        <div role="status" className="space-y-1 rounded-md border border-neutral-200 bg-surface px-4 py-3 text-sm">
          {result.found.length ? (
            <p>Aus dem Auftrag übernommen{result.source === "ki" ? " (KI)" : ""}: {result.found.join(" · ")}. Bitte kurz prüfen{!result.values.customerId && ", den Kunden wählen"} und speichern.</p>
          ) : (
            <p>Im Text war nichts Sicheres zu finden. Bitte trag den Einsatz selbst ein.</p>
          )}
          {result.note && <Callout tone="warning">{result.note}</Callout>}
        </div>
      )}
      <JobForm key={`${formKey}-${imported?.n ?? 0}`} action={action} options={options} defaults={imported ? { ...defaults, ...imported.values } : defaults}
        submitLabel="Einsatz speichern" saveAndNext ku={ku} />
    </div>
  );
}
