"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { Input, PrimaryButton, Select } from "@/components/form";
import { addAddress, addContact } from "../actions";
import { FocusFirstError } from "@/components/focus-first-error";

export function AddContactForm({ customerId }: { customerId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addContact.bind(null, customerId), undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) { ref.current?.reset(); setOpen(false); }
  }, [state]);
  const e = state?.fieldErrors ?? {};
  const r = state?.values ?? {};

  if (!open) return <button className="mt-4 text-sm link" onClick={() => setOpen(true)}>+ Ansprechpartner hinzufügen</button>;
  return (
    <form key={JSON.stringify(state?.values ?? null)} ref={ref} action={action} className="mt-4 grid gap-3 border-t border-neutral-200 pt-4 sm:grid-cols-2">
      <FocusFirstError state={state} />
      <Input label="Name *" name="name" defaultValue={r.name} error={e.name} required />
      <Input label="Funktion" name="role" defaultValue={r.role} placeholder="z. B. IT-Leitung" />
      <Input label="E-Mail" name="email" defaultValue={r.email} type="email" error={e.email} />
      <Input label="Telefon" name="phone" defaultValue={r.phone} />
      <div className="sm:col-span-2"><PrimaryButton disabled={pending}>Hinzufügen</PrimaryButton></div>
    </form>
  );
}

export function AddAddressForm({ customerId }: { customerId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addAddress.bind(null, customerId), undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) { ref.current?.reset(); setOpen(false); }
  }, [state]);
  const e = state?.fieldErrors ?? {};
  const r = state?.values ?? {};

  if (!open) return <button className="mt-4 text-sm link" onClick={() => setOpen(true)}>+ Adresse hinzufügen</button>;
  return (
    <form key={JSON.stringify(state?.values ?? null)} ref={ref} action={action} className="mt-4 grid gap-3 border-t border-neutral-200 pt-4 sm:grid-cols-6">
      <FocusFirstError state={state} />
      <div className="sm:col-span-3">
        <Select label="Art" name="kind" defaultValue={r.kind ?? "billing"}>
          <option value="billing">Rechnungsadresse</option>
          <option value="site">Einsatzort</option>
        </Select>
      </div>
      <div className="sm:col-span-3"><Input label="Bezeichnung" name="label" defaultValue={r.label} placeholder="z. B. Filiale Nord" /></div>
      <div className="sm:col-span-6"><Input label="Straße und Hausnummer *" name="street" defaultValue={r.street} error={e.street} required /></div>
      <div className="sm:col-span-2"><Input label="PLZ *" name="postalCode" defaultValue={r.postalCode} error={e.postalCode} required /></div>
      <div className="sm:col-span-4"><Input label="Ort *" name="city" defaultValue={r.city} error={e.city} required /></div>
      <div className="sm:col-span-6"><PrimaryButton disabled={pending}>Hinzufügen</PrimaryButton></div>
    </form>
  );
}
