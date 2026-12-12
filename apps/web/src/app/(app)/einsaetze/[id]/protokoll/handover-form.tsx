"use client";
import type { DamageMark } from "@kos/core";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { DamageSketchEditor } from "@/components/damage-sketch";
import { FocusFirstError } from "@/components/focus-first-error";
import { buttonClass, Input, Textarea } from "@/components/form";
import { SignaturePad } from "@/components/signature-pad";
import { Steps } from "@/components/steps";
import type { FormState } from "@/lib/form";
import { counterpartLabel, FUEL_LEVELS, HANDOVER_CONDITIONS, HANDOVER_ITEMS, type HandoverKind } from "@/lib/handover-labels";
import { HandoverPhotos, OdometerPhoto, type OdometerResult } from "./photos";

export type HandoverFormValues = {
  date: string;
  time: string;
  place: string;
  vehicle: string;
  licensePlate: string;
  vin: string;
  odometerKm: string;
  fuel: string;
  charge: string;
  keys: string;
  items: string[];
  itemsOther: string;
  conditions: string[];
  damage: "" | "none" | "some";
  damages: string;
  damageMarks: DamageMark[];
  notes: string;
  counterpartName: string;
  counterpartSignature: string;
  driverName: string;
  driverSignature: string;
  signedOnPaper: boolean;
  /** Nach dem Abschluss per Mail an den Kunden (wird nicht im Protokoll gespeichert) */
  sendMail: boolean;
  mailTo: string;
};

/** Die Schrittfolge (Konzept v3, D3): je Schritt die Felder, damit ein Fehler zum richtigen Schritt springt. */
const STEPS = [
  { title: "Fahrzeug", fields: ["date", "time", "place", "vehicle", "licensePlate", "vin", "keys", "itemsOther"] },
  { title: "km-Stand und Tank", fields: ["odometerKm", "fuel", "charge"] },
  { title: "Schäden", fields: ["damage", "damages", "damageMarks", "notes"] },
  { title: "Fotos", fields: [] },
  { title: "Unterschriften", fields: ["counterpartName", "counterpartSignature", "driverName", "driverSignature", "signedOnPaper", "sendMail", "mailTo"] },
] as const;
const LAST = STEPS.length - 1;
const stepOf = (field: string) => STEPS.findIndex((st) => (st.fields as readonly string[]).includes(field));

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="card p-4">
      <legend className="px-1 text-sm font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}

/** Auswahl als Knopfreihe (Tankstand, Schäden ja/nein): auf dem Handy mit dem Daumen gut zu treffen. */
function Choice({ name, options, value, onChange, error, label }: {
  name: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  error?: string;
  label: string;
}) {
  return (
    <div className="text-sm">
      <span className="text-neutral-700">{label}</span>
      <div role="radiogroup" aria-label={label} aria-invalid={error ? true : undefined}
        className={`mt-1 flex flex-wrap gap-1.5 rounded-md ${error ? "ring-1 ring-red-500 ring-offset-2" : ""}`} tabIndex={error ? -1 : undefined}>
        {options.map((o) => (
          <label key={o.value}
            className={`cursor-pointer rounded-md border px-3 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus ${value === o.value ? "border-accent bg-accent text-on-accent" : "border-neutral-300 bg-surface hover:bg-neutral-50"}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      {error && <span data-field-error className="mt-1 block text-xs text-red-600">{error}</span>}
    </div>
  );
}

export function HandoverForm({ action, handoverId, kind, initial, photos, otherKm, prefilledFromPickup, mailConfigured }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  handoverId: string;
  kind: HandoverKind;
  initial: HandoverFormValues;
  photos: { id: string; name: string }[];
  /** km-Stand des anderen Protokolls (bei der Übergabe: Abholung), für den Hinweis „gefahren“ */
  otherKm: number | null;
  /** Übergabe: Fahrzeug, Schlüssel und Schäden stammen aus der Abholung */
  prefilledFromPickup: boolean;
  /** E-Mail-Versand eingerichtet */
  mailConfigured: boolean;
}) {
  // Bricht das Netz ab, bleibt alles im Formular und geht noch einmal raus, sobald die Verbindung zurück ist
  const retry = useRef<FormData | null>(null);
  const [state, formAction, pending] = useActionState(async (prev: FormState, fd: FormData): Promise<FormState> => {
    try {
      retry.current = null;
      return await action(prev, fd);
    } catch (err) {
      if (!(err instanceof TypeError) && navigator.onLine) throw err;
      retry.current = fd;
      return { error: "Keine Verbindung. Deine Angaben bleiben hier und gehen raus, sobald das Netz zurück ist.", values: prev?.values };
    }
  }, undefined);
  useEffect(() => {
    const again = () => { const fd = retry.current; if (fd) startTransition(() => formAction(fd)); };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [formAction]);
  const [v, setV] = useState(initial);
  // Aktueller Schritt; bleibt beim Neuladen erhalten (z. B. nach dem Wechsel in die Kamera)
  const storeKey = `kos-protokoll-${handoverId}`;
  const [step, setStepRaw] = useState(0);
  useEffect(() => {
    const saved = Number(sessionStorage.getItem(storeKey));
    if (saved > 0 && saved <= LAST) setStepRaw(saved);
  }, [storeKey]);
  const setStep = setStepRaw;
  const shown = useRef(step);
  useEffect(() => {
    sessionStorage.setItem(storeKey, String(step));
    // Neuer Schritt beginnt oben (nicht beim ersten Anzeigen)
    if (shown.current !== step) window.scrollTo({ top: 0 });
    shown.current = step;
  }, [step, storeKey]);
  // Nach „Weiter“: gespeichert, dann zum nächsten Schritt; bei einem Fehler zum Schritt mit dem ersten Fehler
  const advance = useRef(false);
  const [seen, setSeen] = useState<FormState>(undefined);
  if (state !== seen) {
    setSeen(state);
    const bad = Object.keys(state?.fieldErrors ?? {}).map(stepOf).filter((i) => i >= 0);
    if (bad.length) setStepRaw(Math.min(...bad));
    else if (state?.ok && advance.current) setStepRaw((i) => Math.min(i + 1, LAST));
  }
  useEffect(() => {
    advance.current = false;
  }, [state]);
  // Fehler eines Feldes verschwinden, sobald man es korrigiert (sonst bliebe z. B. der km-Hinweis bis zum nächsten Speichern verdeckt)
  const [fixed, setFixed] = useState<{ state: FormState; keys: string[] }>({ state, keys: [] });
  if (fixed.state !== state) setFixed({ state, keys: [] });
  const e = Object.fromEntries(Object.entries(state?.fieldErrors ?? {}).filter(([k]) => !(fixed.state === state && fixed.keys.includes(k))));
  const change = <K extends keyof HandoverFormValues>(k: K, value: HandoverFormValues[K]) => {
    setV((old) => ({ ...old, [k]: value }));
    if (state?.fieldErrors?.[k]) setFixed((f) => ({ ...f, keys: [...f.keys, k] }));
  };
  const set = <K extends keyof HandoverFormValues>(k: K) => (value: HandoverFormValues[K]) => change(k, value);
  const text = (k: keyof HandoverFormValues) => ({
    name: k,
    value: v[k] as string,
    onChange: (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(k, ev.target.value as HandoverFormValues[typeof k]),
    error: e[k],
  });
  const toggle = (k: "items" | "conditions", item: string) =>
    setV((old) => ({ ...old, [k]: old[k].includes(item) ? old[k].filter((x) => x !== item) : [...old[k], item] }));

  // Tachofoto: erkannten km-Stand eintragen, wenn das Feld leer ist; sonst als Vorschlag zeigen
  const [reading, setReading] = useState<OdometerResult | null>(null);
  const onOdometer = (r: OdometerResult) => {
    setReading(r);
    if (r.km != null && !v.odometerKm.trim()) change("odometerKm", String(r.km));
    if (!v.fuel && !v.charge) {
      if (r.charge != null) change("charge", String(r.charge));
      else if (r.fuel) change("fuel", r.fuel);
    }
  };
  const km = Number(v.odometerKm.replace(/\./g, ""));
  const driven = otherKm != null && v.odometerKm && Number.isFinite(km) ? (kind === "delivery" ? km - otherKm : otherKm - km) : null;

  // Absenden ohne <form action>: React setzt das Formular danach sonst zurück, und Häkchen und Auswahlknöpfe
  // stünden wieder auf dem Stand beim Laden, obwohl der State etwas anderes sagt.
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    const submitter = (ev.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.name) fd.set(submitter.name, submitter.value);
    advance.current = submitter?.dataset.next === "1";
    startTransition(() => formAction(fd));
  };
  // Enter in einem Feld: wie „Weiter“, im letzten Schritt nur speichern (abschließen nur mit dem Knopf)
  const onKey = (ev: React.KeyboardEvent<HTMLFormElement>) => {
    if (ev.key !== "Enter" || !(ev.target instanceof HTMLInputElement) || ev.target.type === "checkbox" || ev.target.type === "radio") return;
    ev.preventDefault();
    ev.currentTarget.querySelector<HTMLButtonElement>(step < LAST ? "button[data-next]" : "button[data-save]")?.click();
  };

  return (
    <form onSubmit={submit} onKeyDown={onKey} className="space-y-4" noValidate>
      <FocusFirstError state={state} />
      <Steps titles={STEPS.map((st) => st.title)} current={step} onSelect={setStep} />
      <div hidden={step !== 0} className="space-y-4">
        <Section title="Wann und wo">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Input label="Datum" type="date" {...text("date")} />
            <Input label="Uhrzeit" type="time" {...text("time")} />
            <div className="col-span-2"><Input label="Ort" {...text("place")} placeholder={kind === "pickup" ? "Abholort" : "Zielort"} /></div>
          </div>
        </Section>

        <Section title="Fahrzeug">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="col-span-2"><Input label="Marke und Modell" {...text("vehicle")} placeholder="z. B. VW Golf 8 Variant" /></div>
            <Input label="Kennzeichen" {...text("licensePlate")} autoCapitalize="characters" />
            <Input label="FIN (optional)" {...text("vin")} autoCapitalize="characters" hint="17 Zeichen, steht im Fahrzeugschein" />
            <Input label="Schlüssel (Anzahl)" inputMode="numeric" {...text("keys")} />
          </div>
        </Section>

        <Section title="Beim Fahrzeug">
          <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            {HANDOVER_ITEMS.map((item) => (
              <label key={item} className="flex items-center gap-2">
                <input type="checkbox" name="items" value={item} checked={v.items.includes(item)} onChange={() => toggle("items", item)} className="size-4" />
                {item}
              </label>
            ))}
          </div>
          <div className="mt-3"><Input label="Sonstiges" {...text("itemsOther")} placeholder="z. B. Winterreifen im Kofferraum" /></div>
        </Section>

      </div>

      <div hidden={step !== 1} className="space-y-4">
        <Section title="km-Stand und Tank">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Input label="km-Stand" inputMode="numeric" {...text("odometerKm")}
                hint={driven != null && driven >= 0 ? `${driven.toLocaleString("de-DE")} km ${kind === "delivery" ? "seit der Abholung" : "bis zur Übergabe"}` : undefined} />
            </div>
            <div className="space-y-1">
              <OdometerPhoto handoverId={handoverId} onRead={onOdometer} />
              {reading && (
                <p role="status" className="text-xs text-neutral-600">
                  {reading.km != null ? (
                    <>
                      Erkannt{reading.source === "ki" ? " (KI)" : ""}: {reading.km.toLocaleString("de-DE")} km. Bitte mit dem Foto vergleichen (Foto {reading.photo}).{" "}
                      {String(reading.km) !== v.odometerKm.replace(/\./g, "").trim() && (
                        <button type="button" className="link font-medium" onClick={() => change("odometerKm", String(reading.km))}>Übernehmen</button>
                      )}
                    </>
                  ) : (
                    <>km-Stand nicht sicher erkannt. Das Foto ist als Foto {reading.photo} gespeichert, bitte den km-Stand eintragen.</>
                  )}
                  {reading.note && <span className="block text-amber-700">{reading.note}</span>}
                </p>
              )}
            </div>
            <Choice label="Tank" name="fuel" value={v.fuel} onChange={(x) => { change("fuel", x); setV((o) => ({ ...o, charge: "" })); }} error={e.fuel}
              options={FUEL_LEVELS.map((f) => ({ value: f, label: f }))} />
            <div className="w-40">
              <Input label="oder Akku in %" inputMode="numeric" {...text("charge")} error={e.charge}
                onChange={(ev) => { const x = ev.target.value; change("charge", x); if (x) change("fuel", ""); }} />
            </div>
          </div>
        </Section>

      </div>

      <div hidden={step !== 2} className="space-y-4">
        <Section title="Zustand">
          <div className="space-y-3">
            <Choice label="Schäden" name="damage" value={v.damage} onChange={(x) => set("damage")(x as HandoverFormValues["damage"])} error={e.damage}
              options={[{ value: "none", label: "Keine sichtbaren Schäden" }, { value: "some", label: "Schäden vorhanden" }]} />
            {v.damage === "some" && (
              <div className="space-y-3">
                {prefilledFromPickup && <p className="text-xs text-amber-700">Von der Abholung übernommen (Fotonummern aus dem Abholprotokoll). Bitte prüfen, ob etwas dazugekommen ist.</p>}
                <DamageSketchEditor name="damageMarks" initial={v.damageMarks} onChange={(m) => change("damageMarks", m)} />
                <Textarea label={v.damageMarks.length ? "Weitere Angaben zu den Schäden (optional)" : "Oder die Schäden beschreiben"} rows={3} {...text("damages")}
                  placeholder={"Einen pro Zeile, mit Fotonummer, z. B.\nKratzer Stoßstange hinten links (Foto 6)\nSteinschlag Frontscheibe (Foto 7)"} />
              </div>
            )}
            <div className="text-sm">
              <span className="text-neutral-700">Sichtprüfung erschwert durch</span>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
                {HANDOVER_CONDITIONS.map((c) => (
                  <label key={c} className="flex items-center gap-2">
                    <input type="checkbox" name="conditions" value={c} checked={v.conditions.includes(c)} onChange={() => toggle("conditions", c)} className="size-4" />
                    {c}
                  </label>
                ))}
              </div>
            </div>
            <Textarea label="Bemerkungen" rows={2} {...text("notes")} placeholder="z. B. Warnleuchte Reifendruck an, Fahrzeug innen verschmutzt" />
          </div>
        </Section>

      </div>

      <div hidden={step !== 3} className="space-y-4">
        <Section title="Fotos">
          <HandoverPhotos handoverId={handoverId} photos={photos} editable />
        </Section>

      </div>

      <div hidden={step !== LAST} className="space-y-4">
        <Section title="Unterschriften">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Input label={counterpartLabel(kind)} {...text("counterpartName")} placeholder="Name" autoComplete="off" />
              <SignaturePad name="counterpartSignature" label="Unterschrift" initial={initial.counterpartSignature || null}
                error={e.counterpartSignature} onChange={set("counterpartSignature")} />
            </div>
            <div className="space-y-2">
              <Input label="Fahrer" {...text("driverName")} />
              <SignaturePad name="driverSignature" label="Unterschrift" initial={initial.driverSignature || null}
                error={e.driverSignature} onChange={set("driverSignature")} />
            </div>
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" name="signedOnPaper" value="1" checked={v.signedOnPaper} onChange={(ev) => set("signedOnPaper")(ev.target.checked)}
              className="mt-0.5 size-4" aria-invalid={e.signedOnPaper ? true : undefined} />
            <span>
              Auf einem Papierprotokoll unterschrieben
              <span className="block text-xs text-muted">Dann reicht ein Foto davon bei den Fotos.</span>
              {e.signedOnPaper && <span data-field-error className="block text-xs text-red-600">{e.signedOnPaper}</span>}
            </span>
          </label>
        </Section>

        <Section title="An den Kunden">
          {mailConfigured ? (
            <div className="space-y-2 text-sm">
              <label className="flex items-start gap-2">
                <input type="checkbox" name="sendMail" value="1" checked={v.sendMail} onChange={(ev) => change("sendMail", ev.target.checked)} className="mt-0.5 size-4" />
                <span>Nach dem Abschluss das PDF per E-Mail schicken</span>
              </label>
              {v.sendMail && <div className="max-w-sm pl-6"><Input label="An" type="email" autoComplete="off" {...text("mailTo")} /></div>}
            </div>
          ) : (
            <p className="text-sm text-neutral-600">
              Mit eingerichtetem <Link href="/einstellungen/e-mail" className="link">E-Mail-Versand</Link> geht das PDF nach dem Abschluss gleich an den Kunden.
            </p>
          )}
        </Section>

      </div>

      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      {/* Unten in der Daumenzone: Zurück und Weiter; jeder Schritt speichert beim Weitergehen */}
      <div className="flex items-center gap-3 max-sm:sticky max-sm:bottom-[calc(53px+env(safe-area-inset-bottom))] max-sm:z-10 max-sm:-mx-4 max-sm:bg-canvas/95 max-sm:px-4 max-sm:py-3 max-sm:backdrop-blur">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)} disabled={pending} className={buttonClass.secondary}>Zurück</button>}
        {step < LAST ? (
          <button type="submit" name="intent" value="save" data-next="1" disabled={pending} className={`${buttonClass.primary} max-sm:flex-1`}>
            {pending ? "Speichert …" : "Weiter"}
          </button>
        ) : (
          <>
            <button type="submit" name="intent" value="save" data-save hidden aria-hidden="true" tabIndex={-1} />
            <button type="submit" name="intent" value="complete" disabled={pending} className={`${buttonClass.primary} max-sm:flex-1`}>
              {pending ? "Einen Moment …" : "Protokoll abschließen"}
            </button>
          </>
        )}
        <span role="status" className="text-xs text-muted max-sm:hidden">{state?.ok && !pending ? "Gespeichert" : ""}</span>
      </div>
      {step === LAST && <p className="text-xs text-muted">Nach dem Abschluss lässt sich das Protokoll nicht mehr ändern. Es steht dann als PDF bereit.</p>}
    </form>
  );
}
