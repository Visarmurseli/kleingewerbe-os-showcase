"use client";
import { useActionState } from "react";
import { FocusFirstError } from "@/components/focus-first-error";
import { Input, Panel, PrimaryButton, Select } from "@/components/form";
import type { FormState } from "@/lib/form";
import type { CompanyPart } from "./schema";

type Fields = { v: Record<string, string>; e: Record<string, string> };

/** Ein Eingabefeld der Firmendaten mit Wert und Fehler aus dem Formularzustand. */
function field({ v, e }: Fields, name: string, label: string, extra: Record<string, unknown> = {}) {
  return <Input label={label} name={name} defaultValue={v[name] ?? ""} error={e[name]} {...extra} />;
}

/** Absender: Name, Anschrift; ohne setup auch Kontakt. */
export function FirmaFields({ setup = false, ...p }: Fields & { setup?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-6">
      <div className="sm:col-span-3">{field(p, "name", "Firmen- oder Geschäftsname *", { required: true, placeholder: "z. B. Vismuv" })}</div>
      <div className="sm:col-span-3">{field(p, "ownerName", "Inhaber (bei Einzelunternehmen)", { placeholder: "Vor- und Nachname" })}</div>
      <div className="sm:col-span-6">{field(p, "street", "Straße und Hausnummer", { autoComplete: "street-address" })}</div>
      <div className="sm:col-span-2">{field(p, "postalCode", "PLZ", { inputMode: "numeric", autoComplete: "postal-code" })}</div>
      <div className="sm:col-span-4">{field(p, "city", "Ort", { autoComplete: "address-level2" })}</div>
      {!setup && <>
        <div className="sm:col-span-3">{field(p, "email", "E-Mail", { type: "email" })}</div>
        <div className="sm:col-span-3">{field(p, "phone", "Telefon", { type: "tel" })}</div>
        <div className="sm:col-span-6">{field(p, "website", "Website (optional)")}</div>
      </>}
    </div>
  );
}

/** Steuernummer, Umsatzsteuer, Tätigkeitsbeginn; ohne setup auch Vorauszahlungen. */
export function SteuerFields({ setup = false, ...p }: Fields & { setup?: boolean }) {
  const { v } = p;
  return (
    <div className="grid gap-3 sm:grid-cols-6">
      <fieldset className="text-sm sm:col-span-6">
        <legend className="font-medium text-neutral-700">Umsatzsteuer</legend>
        <label className="mt-1.5 flex items-start gap-2">
          <input type="radio" name="taxMode" value="kleinunternehmer" defaultChecked={v.taxMode !== "regel"} className="mt-0.5" /> Kleinunternehmer (§ 19 UStG), keine Umsatzsteuer auf Rechnungen
        </label>
        <label className="mt-1.5 flex items-start gap-2">
          <input type="radio" name="taxMode" value="regel" defaultChecked={v.taxMode === "regel"} className="mt-0.5" /> Regelbesteuerung
        </label>
        {!setup && <p className="mt-2 text-xs text-muted">Ein Wechsel gilt nur für neue Rechnungen. Bereits festgeschriebene Rechnungen bleiben unverändert.</p>}
      </fieldset>
      <div className="sm:col-span-3">{field(p, "taxNumber", "Steuernummer", { placeholder: "z. B. 71/123/45678", hint: "Noch beantragt? Dann leer lassen. Bis sie da ist, gehen nur Rechnungen bis 250 € brutto." })}</div>
      <div className="sm:col-span-3">{field(p, "vatId", "USt-IdNr. (optional)", { placeholder: "DE…" })}</div>
      <div className="sm:col-span-3">{field(p, "businessStartedOn", "Tätigkeitsbeginn (laut Gewerbeanmeldung)", { type: "date", hint: "Im Gründungsjahr gilt für Kleinunternehmer die Umsatzgrenze von 25.000 €." })}</div>
      {!setup && (
        <fieldset className="text-sm sm:col-span-6">
          <legend className="font-medium text-neutral-700">Vorauszahlungen (für den Steuerkalender)</legend>
          <label className="mt-1.5 flex items-start gap-2">
            <input type="checkbox" name="incomeTaxPrepayments" defaultChecked={v.incomeTaxPrepayments === "on"} className="mt-0.5" /> Das Finanzamt hat Einkommensteuer-Vorauszahlungen festgesetzt
          </label>
          <label className="mt-1.5 flex items-start gap-2">
            <input type="checkbox" name="tradeTaxPrepayments" defaultChecked={v.tradeTaxPrepayments === "on"} className="mt-0.5" /> Die Gemeinde hat Gewerbesteuer-Vorauszahlungen festgesetzt
          </label>
          <p className="mt-2 text-xs text-muted">Steht im Steuerbescheid bzw. Vorauszahlungsbescheid. Am Anfang meist nicht; dann leer lassen.</p>
        </fieldset>
      )}
    </div>
  );
}

/** Angaben für die Schätzung der Steuer-Rücklage. */
function ReserveFields(p: Fields) {
  return (
    <>
      <p className="mb-3 text-sm text-neutral-600">Damit schätzt die App in der Übersicht, wie viel vom Gewinn du fürs Finanzamt zurücklegen solltest.</p>
      <div className="grid gap-3 sm:grid-cols-6">
        <div className="sm:col-span-6">{field(p, "otherIncomeCents", "Übriges zu versteuerndes Einkommen im Jahr (€)", { inputMode: "decimal", placeholder: "0",
          hint: "Zum Beispiel Lohn aus einem anderen Job nach Abzug der Werbungskosten. Ein Minijob zählt nicht mit. Kein anderes Einkommen: leer lassen." })}</div>
        <div className="sm:col-span-3">
          <Select label="Kirchensteuer" name="churchTaxRate" defaultValue={p.v.churchTaxRate ?? "0"} error={p.e.churchTaxRate}>
            <option value="0">keine</option>
            <option value="8">8 % (Baden-Württemberg, Bayern)</option>
            <option value="9">9 % (übrige Bundesländer)</option>
          </Select>
        </div>
        <div className="sm:col-span-3">{field(p, "tradeTaxRate", "Gewerbesteuer-Hebesatz der Gemeinde (%)", { inputMode: "numeric", placeholder: "400",
          hint: "Steht auf der Website deiner Gemeinde. Spielt erst ab 24.500 € Gewinn im Jahr eine Rolle." })}</div>
      </div>
    </>
  );
}

/** Bank, IBAN, BIC. */
export function BankFields(p: Fields) {
  return (
    <div className="grid gap-3 sm:grid-cols-6">
      <div className="sm:col-span-6">{field(p, "bankName", "Bank")}</div>
      <div className="sm:col-span-4">{field(p, "iban", "IBAN", { placeholder: "DE.. .... .... .... .... ..", autoComplete: "off" })}</div>
      <div className="sm:col-span-2">{field(p, "bic", "BIC (optional)")}</div>
    </div>
  );
}

/** Eine Seite der Firmendaten in den Einstellungen: Firmendaten, Steuer (mit Rücklage) oder Bankverbindung. */
export function CompanyForm({ action, values, part }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; values: Record<string, string>; part: CompanyPart;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const p = { e: state?.fieldErrors ?? {}, v: state?.values ?? values };

  return (
    <form key={JSON.stringify(state?.values ?? null)} action={formAction} className="space-y-4">
      <FocusFirstError state={state} />
      {part === "firma" && <Panel title="Absender auf Rechnungen"><FirmaFields {...p} /></Panel>}
      {part === "steuer" && <>
        <Panel title="Steuer"><SteuerFields {...p} /></Panel>
        <Panel title="Steuer-Rücklage"><ReserveFields {...p} /></Panel>
      </>}
      {part === "bank" && <Panel title="Bankverbindung"><BankFields {...p} /></Panel>}

      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700">Gespeichert.</p>}
      <PrimaryButton disabled={pending}>Speichern</PrimaryButton>
    </form>
  );
}
