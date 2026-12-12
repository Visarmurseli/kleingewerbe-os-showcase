"use client";
import { formatEuro, jobQuantity, jobValue, minutesBetween, parseDecimal } from "@kos/core";
import { useActionState, useState } from "react";
import { Input, PrimaryButton, Select, Textarea } from "@/components/form";
import type { FormState } from "@/lib/form";
import type { FormOptions } from "@/lib/options";
import { UNITS } from "../leistungen/schema";
import { euroInput, isTransferService } from "./defaults";
import { RouteHelper } from "./route-helper";
import { FocusFirstError } from "@/components/focus-first-error";

const num = (v: string | undefined) => (v ? parseDecimal(v) : null);

export function JobForm({
  action,
  options,
  defaults,
  submitLabel,
  saveAndNext = false,
  ku = false,
  jobId,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  options: FormOptions;
  defaults: Record<string, string>;
  submitLabel: string;
  /** zweiter Knopf „Speichern und nächsten erfassen“ (nur beim Anlegen) */
  saveAndNext?: boolean;
  /** Kleinunternehmer: Preise ohne den Zusatz „netto“ */
  ku?: boolean;
  /** beim Bearbeiten: dieser Einsatz zählt nicht als frühere Fahrt für den Preisvorschlag */
  jobId?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const e = state?.fieldErrors ?? {};
  const [v, setV] = useState<Record<string, string>>(state?.values ?? defaults);
  const set = (k: string) => (ev: { target: { value: string } }) => setV((old) => ({ ...old, [k]: ev.target.value }));

  const service = (id?: string) => options.services.find((x) => x.id === id);
  const customer = (id?: string) => options.customers.find((x) => x.id === id);

  /** Preis, den das Formular von selbst einsetzt: bei Stunden der Stundensatz des Kunden, sonst der Katalogpreis. */
  function autoPrice(serviceId: string | undefined, customerId: string | undefined, unit: string | undefined) {
    const s = service(serviceId);
    const rate = customer(customerId)?.hourlyRateCents ?? null;
    if (s) return s.unit === "Std" && rate != null ? rate : s.priceNetCents;
    return unit === "Std" ? rate : null;
  }

  // Leistung gewählt: Einheit, Text und Preis übernehmen; bei Überführung und Kurier gleich die Fahrt-Felder zeigen
  function chooseService(id: string) {
    const s = service(id);
    setV((old) => ({
      ...old,
      serviceId: id,
      ...(s
        ? {
            unit: s.unit,
            description: old.description && old.description !== service(old.serviceId)?.name ? old.description : s.name,
            unitPrice: euroInput(autoPrice(id, old.customerId, s.unit) ?? s.priceNetCents),
            ...(isTransferService(s.name) ? { showTransfer: "1" } : {}),
          }
        : {}),
    }));
  }

  // Kunde gewechselt: dessen Stundensatz übernehmen, solange der Preis nicht von Hand geändert wurde
  function chooseCustomer(id: string) {
    setV((old) => {
      const before = autoPrice(old.serviceId, old.customerId, old.unit);
      const after = autoPrice(old.serviceId, id, old.unit);
      const current = num(old.unitPrice);
      const untouched = current == null || (before != null && Math.round(current * 100) === before);
      if (!untouched || before === after) return { ...old, customerId: id };
      return { ...old, customerId: id, unitPrice: after != null ? euroInput(after) : "" };
    });
  }

  const minutes = v.timeFrom && v.timeTo ? minutesBetween(v.timeFrom, v.timeTo) : null;
  const odoKm = num(v.odometerStart) != null && num(v.odometerEnd) != null ? num(v.odometerEnd)! - num(v.odometerStart)! : null;
  const km = num(v.kilometers) ?? odoKm;
  const qty =
    v.unit === "Std" && minutes == null
      ? (num(v.quantity) ?? 0)
      : jobQuantity({ unit: v.unit ?? "Std", minutes, breakMinutes: num(v.breakMinutes), kilometers: km, quantity: num(v.quantity) });
  const price = num(v.unitPrice);
  const showTransfer = Boolean(
    v.fromLocation || v.toLocation || v.licensePlate || v.odometerStart || v.unit === "km" || v.showTransfer || isTransferService(service(v.serviceId)?.name),
  );

  return (
    <form action={formAction} className="grid grid-cols-2 gap-4 sm:grid-cols-6">
      <FocusFirstError state={state} />
      <input type="hidden" name="appointmentId" value={v.appointmentId ?? ""} />
      {v.returnTo && <input type="hidden" name="returnTo" value={v.returnTo} />}
      <div className="col-span-2 sm:col-span-3">
        <Select label="Kunde *" name="customerId" value={v.customerId ?? ""} onChange={(ev) => chooseCustomer(ev.target.value)} error={e.customerId}>
          <option value="">– Kunde wählen –</option>
          {options.customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.number})</option>)}
        </Select>
      </div>
      <div className="col-span-2 sm:col-span-3"><Input label="Datum *" name="date" type="date" value={v.date ?? ""} onChange={set("date")} error={e.date} required /></div>

      <div className="col-span-2 sm:col-span-3">
        <Select label="Leistung" name="serviceId" value={v.serviceId ?? ""} onChange={(ev) => chooseService(ev.target.value)}>
          <option value="">– ohne Katalog –</option>
          {options.services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit}, {formatEuro(s.priceNetCents)})</option>)}
        </Select>
      </div>
      <div className="col-span-2 sm:col-span-3"><Input label="Beschreibung auf der Rechnung *" name="description" value={v.description ?? ""} onChange={set("description")} error={e.description} required /></div>

      <div className="sm:col-span-2">
        <Select label="Einheit" name="unit" value={v.unit ?? "Std"} onChange={set("unit")}>
          {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
        </Select>
      </div>
      <div className="sm:col-span-2">
        <Input label={ku ? "Einzelpreis (€) *" : "Einzelpreis netto (€) *"} name="unitPrice" inputMode="decimal" value={v.unitPrice ?? ""} onChange={set("unitPrice")} error={e.unitPrice} />
      </div>
      {v.unit !== "Std" && v.unit !== "km" && (
        <div className="sm:col-span-2"><Input label="Menge" name="quantity" inputMode="decimal" value={v.quantity ?? "1"} onChange={set("quantity")} error={e.quantity} /></div>
      )}

      {v.unit === "Std" && (
        <>
          <div className="sm:col-span-2"><Input label="Von" name="timeFrom" type="time" value={v.timeFrom ?? ""} onChange={set("timeFrom")} /></div>
          <div className="sm:col-span-2"><Input label="Bis" name="timeTo" type="time" value={v.timeTo ?? ""} onChange={set("timeTo")} error={e.timeTo} /></div>
          <div className="sm:col-span-2"><Input label="Pause (Minuten)" name="breakMinutes" inputMode="numeric" value={v.breakMinutes ?? ""} onChange={set("breakMinutes")} error={e.breakMinutes} /></div>
          {minutes == null && (
            <div className="sm:col-span-2"><Input label="oder Stunden direkt" name="quantity" inputMode="decimal" value={v.quantity ?? ""} onChange={set("quantity")} placeholder="z. B. 1,5" /></div>
          )}
        </>
      )}

      {v.unit === "km" && (
        <div className="sm:col-span-2"><Input label="Kilometer" name="kilometers" inputMode="decimal" value={v.kilometers ?? ""} onChange={set("kilometers")} placeholder={odoKm != null ? String(odoKm) : ""} error={e.kilometers} /></div>
      )}

      <div className="col-span-2 sm:col-span-6">
        {!showTransfer ? (
          <button type="button" className="text-sm link" onClick={() => setV((o) => ({ ...o, showTransfer: "1" }))}>
            + Angaben zur Fahrzeugüberführung
          </button>
        ) : (
          <fieldset className="grid grid-cols-2 gap-4 rounded-md border border-neutral-200 p-4 sm:grid-cols-6">
            <legend className="px-1 text-sm font-medium">Fahrzeugüberführung</legend>
            <div className="col-span-2 sm:col-span-3"><Input label="Von (Abholort)" name="fromLocation" list="orte" autoComplete="off" value={v.fromLocation ?? ""} onChange={set("fromLocation")} /></div>
            <div className="col-span-2 sm:col-span-3"><Input label="Nach (Zielort)" name="toLocation" list="orte" autoComplete="off" value={v.toLocation ?? ""} onChange={set("toLocation")} /></div>
            {/* Vorschläge aus früheren Einsätzen */}
            <datalist id="orte">{options.places.map((p) => <option key={p} value={p} />)}</datalist>
            {(v.fromLocation || v.toLocation) && (
              <div className="col-span-2 -mt-2 sm:col-span-6">
                <button type="button" className="text-xs text-neutral-600 underline hover:text-neutral-900"
                  onClick={() => setV((o) => ({ ...o, fromLocation: o.toLocation ?? "", toLocation: o.fromLocation ?? "" }))}>
                  Abholort und Zielort tauschen (Rückfahrt)
                </button>
              </div>
            )}
            <div className="col-span-2 sm:col-span-6">
              <RouteHelper from={v.fromLocation ?? ""} to={v.toLocation ?? ""} customerId={v.customerId} jobId={jobId} configured={options.routeConfigured}
                unit={v.unit ?? "Std"} kilometers={v.kilometers ?? ""}
                onKilometers={(km) => setV((o) => ({ ...o, kilometers: km }))}
                onPrice={(cents) => setV((o) => ({ ...o, unitPrice: euroInput(cents), quantity: "1" }))} />
            </div>
            <div className="col-span-2 sm:col-span-2"><Input label="Kennzeichen" name="licensePlate" value={v.licensePlate ?? ""} onChange={set("licensePlate")} placeholder="B-AB 1234" /></div>
            <div className="sm:col-span-2"><Input label="km-Stand Start" name="odometerStart" inputMode="numeric" value={v.odometerStart ?? ""} onChange={set("odometerStart")} error={e.odometerStart} /></div>
            <div className="sm:col-span-2"><Input label="km-Stand Ende" name="odometerEnd" inputMode="numeric" value={v.odometerEnd ?? ""} onChange={set("odometerEnd")} error={e.odometerEnd} /></div>
            {v.unit !== "km" && <input type="hidden" name="kilometers" value={v.kilometers ?? ""} />}
          </fieldset>
        )}
      </div>

      <div className="col-span-2 sm:col-span-6"><Textarea label="Interne Notiz" name="note" value={v.note ?? ""} onChange={set("note")} /></div>

      <div className="col-span-2 rounded-md bg-neutral-100 px-4 py-3 text-sm sm:col-span-6">
        Abrechnung: <strong>{qty.toLocaleString("de-DE")} {v.unit}</strong>
        {price != null && <> × {formatEuro(Math.round(price * 100))} = <strong>{formatEuro(jobValue(qty, Math.round(price * 100)))}</strong>{!ku && " netto"}</>}
        {v.unit === "Std" && minutes != null && <span className="text-neutral-700"> (auf Viertelstunden aufgerundet)</span>}
      </div>

      {state?.error && <p className="col-span-2 text-sm text-red-600 sm:col-span-6">{state.error}</p>}
      <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-6">
        <PrimaryButton disabled={pending}>{pending ? "Speichern …" : submitLabel}</PrimaryButton>
        {saveAndNext && (
          <button name="weiter" value="1" disabled={pending}
            className="btn-secondary">
            Speichern und nächsten erfassen
          </button>
        )}
      </div>
    </form>
  );
}
