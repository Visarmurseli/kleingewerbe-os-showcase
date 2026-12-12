"use client";
import { useActionState, useEffect, useRef } from "react";
import { Input, PrimaryButton, Select } from "@/components/form";
import type { FormState } from "@/lib/form";
import { UNITS } from "./schema";
import { FocusFirstError } from "@/components/focus-first-error";

export type ServiceValues = { name: string; description: string | null; unit: string; priceNetCents: number; vatRate: number };

export function ServiceForm({
  action,
  values,
  submitLabel,
  defaultVatRate,
  ku = false,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  values?: ServiceValues;
  submitLabel: string;
  defaultVatRate: number;
  /** Kleinunternehmer: Preis ohne „netto“, Steuersatz erst bei Regelbesteuerung */
  ku?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  const e = state?.fieldErrors ?? {};
  const r = state?.values;
  const v = r ?? {
    name: values?.name,
    description: values?.description ?? "",
    unit: values?.unit,
    price: values ? (values.priceNetCents / 100).toFixed(2).replace(".", ",") : "",
    vatRate: String(values?.vatRate ?? defaultVatRate),
  };

  return (
    <form key={JSON.stringify(r ?? null)} ref={ref} action={formAction} className="grid gap-3 sm:grid-cols-6">
      <FocusFirstError state={state} />
      <div className="sm:col-span-4"><Input label="Bezeichnung *" name="name" defaultValue={v.name} error={e.name} placeholder="z. B. Fahrzeugüberführung bis 300 km" required /></div>
      <div className="sm:col-span-2">
        <Select label="Einheit *" name="unit" defaultValue={v.unit ?? "Std"}>
          {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
        </Select>
      </div>
      <div className="sm:col-span-6"><Input label="Beschreibung (erscheint auf der Rechnung)" name="description" defaultValue={v.description} /></div>
      <div className="sm:col-span-3"><Input label={ku ? "Preis (€) *" : "Preis netto (€) *"} name="price" inputMode="decimal" defaultValue={v.price} error={e.price} placeholder="z. B. 65,00" required /></div>
      <div className="sm:col-span-3">
        <Select label={ku ? "Umsatzsteuer (erst ab Regelbesteuerung)" : "Umsatzsteuer"} name="vatRate" defaultValue={v.vatRate}>
          <option value="19">19 %</option>
          <option value="7">7 %</option>
          <option value="0">0 % (steuerfrei)</option>
        </Select>
      </div>
      {state?.error && <p className="text-sm text-red-600 sm:col-span-6">{state.error}</p>}
      <div className="sm:col-span-6"><PrimaryButton disabled={pending}>{submitLabel}</PrimaryButton></div>
    </form>
  );
}
