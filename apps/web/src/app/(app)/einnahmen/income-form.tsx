"use client";
import { formatEuro, parseDecimal } from "@kos/core";
import { startTransition, useActionState, useMemo, useState } from "react";
import { guardFiles } from "@/components/file-guard";
import { FocusFirstError } from "@/components/focus-first-error";
import { Input, PrimaryButton, Select } from "@/components/form";
import { ReceiptPicker } from "@/components/receipt-picker";
import type { FormState } from "@/lib/form";
import { INCOME_KINDS, type IncomeKind, isIncomeKind, sameName } from "@/lib/income-labels";
import type { IncomeJob } from "@/lib/incomes";
import { Callout } from "@/components/states";

export type IncomeCustomer = { id: string; name: string };

const PAYER: Record<IncomeKind, { label: string; placeholder: string }> = {
  self_billing: { label: "Auftraggeber *", placeholder: "z. B. Überführungsdienst Nord GmbH" },
  no_invoice: { label: "Von wem? *", placeholder: "z. B. Max Mustermann" },
  other: { label: "Von wem? *", placeholder: "z. B. Versicherung" },
};
const PURPOSE: Record<IncomeKind, string> = {
  self_billing: "z. B. 3 Überführungen im November",
  no_invoice: "z. B. Kurierfahrt nach Stuttgart, bar bezahlt",
  other: "z. B. Schadensersatz für einen beschädigten Koffer",
};

export function IncomeForm({ action, values, taxMode, today, customers, jobs, submitLabel, hasReceipt = false }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  values: Record<string, string>;
  taxMode: "kleinunternehmer" | "regel";
  today: string;
  customers: IncomeCustomer[];
  /** Offene Einsätze aller Kunden und die schon mit dieser Einnahme abgerechneten */
  jobs: IncomeJob[];
  submitLabel: string;
  /** Es gibt schon einen Beleg (Bearbeiten): Das Feld fügt einen weiteren hinzu. */
  hasReceipt?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [clientError, setClientError] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const e = state?.fieldErrors ?? {};
  const v = values;
  const ku = taxMode === "kleinunternehmer";

  const [kind, setKind] = useState<IncomeKind>(isIncomeKind(v.kind) ? v.kind : "self_billing");
  const [payer, setPayer] = useState(v.payer ?? "");
  const byName = (name: string) => customers.find((c) => sameName(c.name, name))?.id ?? "";
  // Beim Bearbeiten bleibt der gespeicherte Kunde, solange der Name nicht geändert wird (auch wenn der Kunde inzwischen anders heißt).
  const [customerId, setCustomerId] = useState(v.customerId || byName(v.payer ?? ""));
  const [picked, setPicked] = useState<Set<string>>(() => new Set((v.jobIds ?? "").split(",").filter(Boolean)));
  const [gross, setGross] = useState(v.gross ?? "");
  const [vatRate, setVatRate] = useState(v.vatRate ?? (kind === "other" ? "0" : "19"));
  const [vatTouched, setVatTouched] = useState(Boolean(v.vatRate));

  const customerJobs = useMemo(() => jobs.filter((j) => j.customerId === customerId), [jobs, customerId]);
  const showJobs = kind !== "other" && customerJobs.length > 0;
  const sum = customerJobs.filter((j) => picked.has(j.id)).reduce((s, j) => s + j.valueCents, 0);
  const grossCents = (() => {
    const n = parseDecimal(gross);
    return n === null ? null : Math.round(n * 100);
  })();
  const unknownPayer = kind !== "other" && payer.trim().length > 1 && !customerId && jobs.length > 0;

  const chooseKind = (k: IncomeKind) => {
    setKind(k);
    if (!vatTouched) setVatRate(k === "other" ? "0" : "19");
  };
  const onPayer = (name: string) => {
    setPayer(name);
    setCustomerId(byName(name));
  };
  const toggle = (id: string, on: boolean) => setPicked((s) => {
    const next = new Set(s);
    if (on) next.add(id); else next.delete(id);
    return next;
  });

  // Absenden ohne <form action>: React setzt das Formular danach sonst zurück, und Auswahlknöpfe und Häkchen
  // stünden wieder auf dem Stand beim Laden, obwohl der State etwas anderes sagt.
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    const tooBig = guardFiles(ev);
    setClientError(tooBig);
    if (tooBig) return;
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    startTransition(() => formAction(fd));
  };

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-2 gap-3 sm:grid-cols-6">
      <FocusFirstError state={state} />
      {v.bankTransactionId && <input type="hidden" name="bankTransactionId" value={v.bankTransactionId} />}
      <input type="hidden" name="customerId" value={kind === "other" ? "" : customerId} />

      <fieldset className="col-span-2 sm:col-span-6">
        <legend className="mb-1 text-sm font-medium">Art der Einnahme *</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(INCOME_KINDS) as IncomeKind[]).map((k) => (
            <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-lg border bg-surface p-3 text-sm ${kind === k ? "border-neutral-900 ring-1 ring-neutral-900" : "border-neutral-300 hover:border-neutral-500"}`}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => chooseKind(k)} className="mt-0.5" />
              <span>
                <span className="block font-medium">{INCOME_KINDS[k].label}</span>
                <span className="block text-xs text-neutral-600">{INCOME_KINDS[k].hint}</span>
              </span>
            </label>
          ))}
        </div>
        {e.kind && <span data-field-error className="mt-1 block text-xs text-red-600">{e.kind}</span>}
      </fieldset>

      {ku && kind === "self_billing" && (
        <Callout tone="warning" className="col-span-2 sm:col-span-6">
          Steht auf der Gutschrift Umsatzsteuer? Als Kleinunternehmer darfst du keine ausweisen. Widersprich der Gutschrift dann sofort schriftlich
          und bitte um eine neue ohne Umsatzsteuer, sonst schuldest du die ausgewiesene Steuer dem Finanzamt.
        </Callout>
      )}

      <div className="col-span-2 sm:col-span-6">
        <ReceiptPicker label={hasReceipt ? "Weiteren Beleg hinzufügen" : kind === "self_billing" ? "Gutschrift fotografieren oder Datei wählen" : "Beleg fotografieren oder Datei wählen"}
          error={e.file} onBusy={setShrinking} />
      </div>

      <div className="col-span-1 sm:col-span-2">
        <Input label={ku ? "Betrag (€) *" : "Betrag brutto (€) *"} name="gross" inputMode="decimal" value={gross} onChange={(ev) => setGross(ev.target.value)}
          error={e.gross} placeholder="z. B. 450,00" required />
      </div>
      <div className="col-span-1 sm:col-span-2">
        <Input label={kind === "self_billing" ? "Datum der Gutschrift *" : "Datum *"} type="date" name="date" max={today} defaultValue={v.date} error={e.date} required />
      </div>
      <div className="col-span-2 sm:col-span-2">
        <Input label="Eingegangen am" type="date" name="receivedOn" max={today} defaultValue={v.receivedOn} error={e.receivedOn}
          hint="Leer, solange das Geld noch nicht da ist. Erst mit dem Eingang zählt es in der EÜR." />
      </div>

      <div className="col-span-2 sm:col-span-4">
        <Input label={PAYER[kind].label} name="payer" list="income-payers" value={payer} onChange={(ev) => onPayer(ev.target.value)} error={e.payer}
          placeholder={PAYER[kind].placeholder} autoComplete="off" required
          hint={unknownPayer ? "Kein Kunde mit diesem Namen. Wähl ihn aus der Liste, wenn du seine Einsätze als abgerechnet markieren willst." : undefined} />
        <datalist id="income-payers">{customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      </div>
      <div className="col-span-2 sm:col-span-2">
        <Input label={kind === "self_billing" ? "Gutschrift-Nr." : "Beleg-Nr. (optional)"} name="reference" defaultValue={v.reference} error={e.reference} />
      </div>

      <div className={`col-span-2 ${ku ? "sm:col-span-6" : "sm:col-span-4"}`}>
        <Input label="Wofür?" name="description" defaultValue={v.description} error={e.description} placeholder={PURPOSE[kind]} />
      </div>
      {!ku && (
        <div className="col-span-2 sm:col-span-2">
          <Select label="Enthaltene USt." name="vatRate" value={vatRate} onChange={(ev) => { setVatRate(ev.target.value); setVatTouched(true); }}>
            <option value="19">19 %</option><option value="7">7 %</option><option value="0">keine</option>
          </Select>
        </div>
      )}

      {showJobs && (
        <fieldset className="col-span-2 card p-3 sm:col-span-6">
          <legend className="px-1 text-sm font-medium">Damit abgerechnete Einsätze</legend>
          <p className="mb-2 text-xs text-neutral-600">Gewählte Einsätze gelten als abgerechnet und stehen nicht mehr unter „Noch abzurechnen“. Schreib für sie keine eigene Rechnung.</p>
          <ul className="divide-y divide-neutral-100 text-sm">
            {customerJobs.map((j) => (
              <li key={j.id}>
                <label className="flex cursor-pointer items-start gap-2 py-1.5">
                  <input type="checkbox" name="jobIds" value={j.id} checked={picked.has(j.id)} onChange={(ev) => toggle(j.id, ev.target.checked)} className="mt-0.5" />
                  <span className="min-w-0 flex-1 break-words">{j.label}</span>
                  <span className="shrink-0 tabular-nums">{formatEuro(j.valueCents)}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-neutral-600">
            Summe der gewählten Einsätze: <strong className="tabular-nums text-neutral-900">{formatEuro(sum)}</strong>
            {sum > 0 && grossCents !== null && grossCents !== sum && <span className="text-muted"> · Betrag oben: {formatEuro(grossCents)}</span>}
          </p>
        </fieldset>
      )}

      {state?.error && <p role="alert" className="col-span-2 text-sm text-red-600 sm:col-span-6">{state.error}</p>}
      {clientError && <p role="alert" className="col-span-2 text-sm text-red-600 sm:col-span-6">{clientError}</p>}
      <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-6">
        <PrimaryButton disabled={pending || shrinking}>{pending ? "Speichert …" : submitLabel}</PrimaryButton>
      </div>
    </form>
  );
}
