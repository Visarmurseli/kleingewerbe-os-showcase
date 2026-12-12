"use client";
import { useActionState, useState } from "react";
import { Input, PrimaryButton, Select, Textarea } from "@/components/form";
import type { FormState } from "@/lib/form";
import type { FormOptions } from "@/lib/options";
import { FocusFirstError } from "@/components/focus-first-error";
import { isTransferService } from "../einsaetze/defaults";

export type AppointmentDefaults = {
  customerId?: string | null;
  title?: string;
  date?: string;
  from?: string;
  to?: string;
  addressId?: string | null;
  location?: string | null;
  toLocation?: string | null;
  serviceId?: string | null;
  notes?: string | null;
};

export function AppointmentForm({
  action,
  options,
  defaults,
  submitLabel,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  options: FormOptions;
  defaults: AppointmentDefaults;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const e = state?.fieldErrors ?? {};
  const r = state?.values;
  const v: Record<string, string> = r ?? Object.fromEntries(Object.entries(defaults).map(([k, x]) => [k, x ?? ""]));
  const [customerId, setCustomerId] = useState(v.customerId ?? "");
  const customerAddresses = options.addresses.filter((a) => a.customerId === customerId);
  // Überführung (nach Leistung oder Titel) oder schon ein Zielort: Abhol- und Zielort zeigen.
  const [serviceId, setServiceId] = useState(v.serviceId ?? "");
  const [title, setTitle] = useState(v.title ?? "");
  const [showTo, setShowTo] = useState(Boolean(v.toLocation));
  const transfer = showTo || isTransferService(options.services.find((s) => s.id === serviceId)?.name) || isTransferService(title);

  return (
    <form key={JSON.stringify(r ?? null)} action={formAction} className="grid gap-4 sm:grid-cols-6">
      <FocusFirstError state={state} />
      <div className="sm:col-span-3">
        <Select label="Kunde" name="customerId" value={customerId} onChange={(ev) => setCustomerId(ev.target.value)}>
          <option value="">– ohne Kunde –</option>
          {options.customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.number})</option>)}
        </Select>
      </div>
      <div className="sm:col-span-3">
        <Input label="Titel *" name="title" defaultValue={v.title} error={e.title} placeholder="z. B. Überführung Golf nach Hamburg" required
          onChange={(ev) => setTitle(ev.target.value)} />
      </div>
      <div className="sm:col-span-6">
        <Select label="Geplante Leistung" name="serviceId" value={serviceId} onChange={(ev) => setServiceId(ev.target.value)}>
          <option value="">– keine –</option>
          {options.services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
        </Select>
      </div>
      <div className="sm:col-span-2"><Input label="Datum *" name="date" type="date" defaultValue={v.date} error={e.date} required /></div>
      <div className="sm:col-span-2"><Input label="Von *" name="from" type="time" defaultValue={v.from} error={e.from} required /></div>
      <div className="sm:col-span-2"><Input label="Bis *" name="to" type="time" defaultValue={v.to} error={e.to} required /></div>
      <div className="sm:col-span-3">
        <Select label={transfer ? "Abholort aus Kundenadressen" : "Ort aus Kundenadressen"} name="addressId" defaultValue={v.addressId} key={customerId}>
          <option value="">– freie Eingabe –</option>
          {customerAddresses.map((a) => (
            <option key={a.id} value={a.id}>{a.label ? `${a.label}: ` : a.kind === "billing" ? "Rechnungsadresse: " : ""}{a.text}</option>
          ))}
        </Select>
      </div>
      <div className="sm:col-span-3">
        <Input label={transfer ? "oder Abholort / Treffpunkt" : "oder Ort / Treffpunkt"} name="location" list="orte" autoComplete="off" defaultValue={v.location}
          placeholder="z. B. Hbf Hannover" />
      </div>
      {transfer ? (
        <div className="sm:col-span-3">
          <Input label="Zielort" name="toLocation" list="orte" autoComplete="off" defaultValue={v.toLocation} placeholder="z. B. Autohaus Berlin-Mitte"
            onChange={(ev) => ev.target.value && setShowTo(true)} />
        </div>
      ) : (
        <div className="-mt-2 sm:col-span-6">
          <button type="button" className="text-sm link" onClick={() => setShowTo(true)}>+ Zielort (Überführung)</button>
        </div>
      )}
      <datalist id="orte">{options.places.map((p) => <option key={p} value={p} />)}</datalist>
      <div className="sm:col-span-6"><Textarea label="Notizen" name="notes" defaultValue={v.notes} /></div>
      {state?.error && <p className="text-sm text-red-600 sm:col-span-6">{state.error}</p>}
      <div className="sm:col-span-6"><PrimaryButton disabled={pending}>{pending ? "Speichern …" : submitLabel}</PrimaryButton></div>
    </form>
  );
}
