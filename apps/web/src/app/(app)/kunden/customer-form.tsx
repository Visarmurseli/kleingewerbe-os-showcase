"use client";
import { useActionState } from "react";
import { Input, PrimaryButton, Select, Textarea } from "@/components/form";
import type { FormState } from "@/lib/form";
import { FocusFirstError } from "@/components/focus-first-error";

export type CustomerFormValues = {
  type: string;
  name: string;
  email: string | null;
  phone: string | null;
  vatId: string | null;
  leitwegId: string | null;
  einvoiceFormat: string;
  paymentTermDays: number;
  hourlyRateCents: number | null;
  notes: string | null;
};

export function CustomerForm({
  action,
  values,
  withAddress,
  submitLabel,
  ku = false,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  values?: CustomerFormValues;
  withAddress?: boolean;
  submitLabel: string;
  /** Kleinunternehmer: Stundensatz ohne „netto“ */
  ku?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const e = state?.fieldErrors ?? {};
  // Nach einem Fehler die zuletzt eingegebenen Werte zeigen, sonst die gespeicherten.
  const r = state?.values;
  const v: Partial<Record<keyof CustomerFormValues | "street" | "postalCode" | "city", string>> = r ?? {
    type: values?.type,
    name: values?.name,
    email: values?.email ?? "",
    phone: values?.phone ?? "",
    vatId: values?.vatId ?? "",
    leitwegId: values?.leitwegId ?? "",
    einvoiceFormat: values?.einvoiceFormat,
    paymentTermDays: values ? String(values.paymentTermDays) : undefined,
    hourlyRateCents:
      values?.hourlyRateCents != null ? (values.hourlyRateCents / 100).toFixed(2).replace(".", ",") : "",
    notes: values?.notes ?? "",
  };
  const rate = r ? r.hourlyRate : v.hourlyRateCents;

  return (
    <form key={JSON.stringify(r ?? null)} action={formAction} className="space-y-6">
      <FocusFirstError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Art" name="type" defaultValue={v.type ?? "company"}>
          <option value="company">Firma</option>
          <option value="person">Privatperson</option>
        </Select>
        <Input label="Name *" name="name" defaultValue={v.name} error={e.name} required />
        <Input label="E-Mail" name="email" type="email" defaultValue={v.email} error={e.email} />
        <Input label="Telefon" name="phone" defaultValue={v.phone} error={e.phone} />
      </div>

      {withAddress && (
        <fieldset className="grid gap-4 sm:grid-cols-6">
          <legend className="mb-2 text-sm font-medium">Rechnungsadresse</legend>
          <div className="sm:col-span-6">
            <Input label="Straße und Hausnummer" name="street" defaultValue={v.street} error={e.street} />
          </div>
          <div className="sm:col-span-2">
            <Input label="PLZ" name="postalCode" defaultValue={v.postalCode} error={e.postalCode} />
          </div>
          <div className="sm:col-span-4">
            <Input label="Ort" name="city" defaultValue={v.city} error={e.city} />
          </div>
        </fieldset>
      )}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Abrechnung</legend>
        <Input label={ku ? "Stundensatz (€)" : "Stundensatz netto (€)"} name="hourlyRate" inputMode="decimal" placeholder="z. B. 65,00" defaultValue={rate} error={e.hourlyRate} />
        <Input label="Zahlungsziel (Tage)" name="paymentTermDays" type="number" min={0} max={365} defaultValue={v.paymentTermDays ?? "14"} error={e.paymentTermDays} />
        <Input label="USt-IdNr." name="vatId" placeholder="DE123456789" defaultValue={v.vatId} error={e.vatId} />
        <Select label="Rechnungsformat" name="einvoiceFormat" defaultValue={v.einvoiceFormat ?? "zugferd"}>
          <option value="zugferd">ZUGFeRD (PDF mit XML, Standard)</option>
          <option value="xrechnung">XRechnung (Behörden)</option>
          <option value="pdf">Nur PDF (Privatkunden)</option>
        </Select>
        <Input label="Leitweg-ID (nur Behörden)" name="leitwegId" defaultValue={v.leitwegId} error={e.leitwegId} />
      </fieldset>

      <Textarea label="Notizen" name="notes" defaultValue={v.notes} />

      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <PrimaryButton disabled={pending}>{pending ? "Speichern …" : submitLabel}</PrimaryButton>
    </form>
  );
}
