"use client";
import { guardFiles } from "@/components/file-guard";
import { EXPENSE_CATEGORIES, guessExpenseCategory } from "@kos/core";
import Link from "next/link";
import { type ReactNode, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Input, PrimaryButton, SecondaryButton, Select } from "@/components/form";
import type { FormState } from "@/lib/form";
import { FocusFirstError } from "@/components/focus-first-error";
import { ReceiptPicker } from "@/components/receipt-picker";
import type { ExpenseJob } from "@/lib/expense-jobs";
import type { RecognizedFields } from "@/lib/receipt-recognition";
import { type RecognizeResult, recognizeAction } from "./recognize";
import { undoExpense } from "./actions";
import { Callout } from "@/components/states";

/** Bekannter Händler mit der Kategorie seiner letzten Ausgabe. */
export type KnownSupplier = { name: string; category: string };

/** Belegerkennung im Formular: Felder in locked bleiben unberührt (z. B. Betrag aus dem Kontoauszug). */
export type RecognizeOptions = { locked?: string[]; inboxItemId?: string };

type RecognitionState = { status: "running" } | { status: "done"; result: RecognizeResult };

export function ExpenseForm({ action, values, taxMode, today, submitLabel, allowMore, quick, suppliers, hasReceipt = false, job, jobs, billedOn, recognize, secondary }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  values?: Record<string, string>;
  taxMode: "kleinunternehmer" | "regel";
  today: string;
  submitLabel: string;
  allowMore?: boolean;
  /** Foto aus „Beleg fotografieren“: nur „Speichern“, danach bleibt die Seite für den nächsten Beleg */
  quick?: boolean;
  suppliers: KnownSupplier[];
  /** Es gibt schon einen Beleg (Bearbeiten): Das Feld fügt einen weiteren hinzu. */
  hasReceipt?: boolean;
  /** Fester Einsatz: Rückfahrt aus dem Einsatz erfasst oder die Ausgabe ist ihm schon zugeordnet. */
  job?: ExpenseJob | null;
  /** Einsätze zur Auswahl über „+ Einsatz zuordnen“ */
  jobs?: ExpenseJob[];
  /** Steht schon auf einer Rechnung: Einsatz und Weiterberechnen bleiben dann, wie sie sind. */
  billedOn?: { href: string; label: string } | null;
  /** Gewählten Beleg auslesen und leere bzw. unberührte Felder füllen (nur beim Erfassen) */
  recognize?: RecognizeOptions;
  /** Weiterer Knopf neben dem Hauptknopf, z. B. „Verwerfen“ im Belegeingang (gehört über form="…" zu einem eigenen Formular) */
  secondary?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [clientError, setClientError] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  // Felder, die du selbst bearbeitet hast: Die Belegerkennung lässt sie in Ruhe.
  const touched = useRef(new Set<string>());
  const runId = useRef(0);
  const [recognition, setRecognition] = useState<RecognitionState | null>(null);
  // Felder, die die Belegerkennung gefüllt hat: tragen „erkannt“, bis du sie änderst
  const [found, setFound] = useState<Set<string>>(() => new Set());
  const picker = useRef<{ open: () => void }>(null);
  useEffect(() => {
    // Am PC gleich den nächsten Betrag tippen; nach dem Foto kommt der nächste Beleg über den Toast (kein Fokus, sonst öffnet die Tastatur)
    if (state?.ok && !quick) ref.current?.querySelector<HTMLInputElement>("input[name=gross]")?.focus();
    // Gespeichert und auf der Seite geblieben: Rückgängig und der nächste Beleg direkt aus dem Toast
    if (state?.ok && state.id) {
      const id = state.id;
      toast.success(state.message ?? "Ausgabe gespeichert", {
        duration: 8000,
        action: { label: "Noch einen Beleg", onClick: () => picker.current?.open() },
        cancel: { label: "Rückgängig", onClick: () => { void undoExpense(id).then((r) => (r.ok ? toast("Ausgabe storniert") : toast.error(r.error ?? "Ging nicht"))); } },
      });
    }
    if (state) {
      // Nach dem Absenden ist das Formular neu: Eingaben zählen wieder frei, eine laufende Erkennung verfällt.
      touched.current = new Set();
      runId.current++;
    }
  }, [state]);
  const e = state?.fieldErrors ?? {};
  const v = state?.values ?? values ?? { date: today, paidOn: today, vatRate: "19", euerCategory: "" };

  // Kategorie aus der letzten Ausgabe beim selben Händler, sonst ein Vorschlag nach dem Namen.
  // Sobald die Kategorie von Hand gewählt wurde, bleibt sie.
  const known = useMemo(() => new Map(suppliers.map((s) => [s.name.trim().toLowerCase(), s.category])), [suppliers]);
  const [category, setCategory] = useState(v.euerCategory ?? "");
  const [source, setSource] = useState<{ kind: "user" | "history" | "guess" | "ki"; supplier?: string } | null>(v.euerCategory ? { kind: "user" } : null);
  // Nach „Speichern und nächste“ ist das Formular leer: Die Kategorie wird dann für die nächste Ausgabe wieder frei vorgeschlagen.
  // Einsatz: fest vorgegeben oder über „+ Einsatz zuordnen“ gewählt; Weiterberechnen wie zuletzt bei diesem Kunden.
  const [jobId, setJobId] = useState(job?.id ?? v.jobId ?? "");
  const [pickJob, setPickJob] = useState(!job && Boolean(v.jobId));
  const selected = job ?? jobs?.find((j) => j.id === jobId) ?? null;
  const [rebill, setRebill] = useState(v.rebill ? v.rebill === "1" : selected?.rebill ?? true);
  const [savedAt, setSavedAt] = useState(state?.ok);
  if (state?.ok !== savedAt) {
    setSavedAt(state?.ok);
    if (state?.ok) {
      setCategory("");
      setSource(null);
      setRecognition(null);
      setFound(new Set());
      if (!job) {
        setJobId("");
        setPickJob(false);
      }
    }
  }
  const onSupplier = (name: string) => {
    if (source?.kind === "user") return;
    const fromHistory = known.get(name.trim().toLowerCase());
    const next = fromHistory && fromHistory in EXPENSE_CATEGORIES ? fromHistory : guessExpenseCategory(name);
    if (next) {
      setCategory(next);
      setSource({ kind: fromHistory ? "history" : "guess", supplier: name.trim() });
    } else if (source) {
      setCategory("");
      setSource(null);
    }
  };
  const categoryHint = source?.kind === "history" ? `Wie bei deiner letzten Ausgabe bei „${source.supplier}“`
    : source?.kind === "guess" ? "Vorschlag anhand des Händlers, bitte kurz prüfen"
    : source?.kind === "ki" ? "Vorschlag der KI, bitte kurz prüfen" : undefined;

  /** Trägt erkannte Werte ein: nur in Felder, die du nicht selbst bearbeitet hast und die nicht festliegen. */
  const applyRecognized = (f: RecognizedFields) => {
    const form = ref.current;
    if (!form) return;
    const locked = new Set(recognize?.locked ?? []);
    const set = (name: string, value: string | undefined, onlyEmpty = false) => {
      const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
      if (value === undefined || !el || locked.has(name) || touched.current.has(name)) return false;
      if (onlyEmpty && el.value.trim()) return false;
      if (el instanceof HTMLSelectElement && ![...el.options].some((o) => o.value === value)) return false;
      el.value = value;
      return true;
    };
    const hit = new Set<string>();
    const mark = (name: string, ok: boolean) => { if (ok) hit.add(name); return ok; };
    mark("gross", set("gross", f.gross));
    const paidBefore = (form.elements.namedItem("paidOn") as HTMLInputElement | null)?.value;
    mark("date", set("date", f.date));
    // Bezahlt am: aus dem Beleg; sonst wandert ein noch voreingestelltes „heute“ mit dem Belegdatum mit.
    if (f.paidOn !== undefined) mark("paidOn", set("paidOn", f.paidOn));
    else if (f.date && paidBefore === today) set("paidOn", f.date);
    mark("vatRate", set("vatRate", f.vatRate));
    mark("supplierReference", set("supplierReference", f.supplierReference, true));
    mark("description", set("description", f.description, true));
    const supplierSet = mark("supplier", set("supplier", f.supplier, f.supplierFrom === "guess"));
    setFound(hit);
    if (f.euerCategory && f.euerCategory in EXPENSE_CATEGORIES && source?.kind !== "user" && source?.kind !== "history") {
      setCategory(f.euerCategory);
      setSource({ kind: "ki" });
    } else if (supplierSet && f.supplier) onSupplier(f.supplier);
  };

  const recognizeNow = async (input: { file?: File; inboxItemId?: string }) => {
    const id = ++runId.current;
    setRecognition({ status: "running" });
    const fd = new FormData();
    if (input.file) fd.set("file", input.file);
    if (input.inboxItemId) fd.set("inboxItemId", input.inboxItemId);
    let result: RecognizeResult;
    try {
      result = await recognizeAction(fd);
    } catch {
      result = { error: "Der Beleg konnte gerade nicht gelesen werden." };
    }
    if (id !== runId.current) return; // inzwischen anderer Beleg gewählt oder gespeichert
    if ("source" in result) applyRecognized(result.fields);
    setRecognition({ status: "done", result });
  };
  // Mail aus dem Belegeingang ohne E-Rechnung: Anhang gleich beim Öffnen lesen.
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !recognize?.inboxItemId) return;
    autoRan.current = true;
    void recognizeNow({ inboxItemId: recognize.inboxItemId });
  });
  const ku = taxMode === "kleinunternehmer";

  return (
    <form onSubmit={(ev) => setClientError(guardFiles(ev))} ref={ref}
      onInput={(ev) => {
        const t = ev.target as HTMLInputElement;
        if (!t.name || t.type === "file") return;
        touched.current.add(t.name);
        if (found.has(t.name)) setFound((f) => { const n = new Set(f); n.delete(t.name); return n; });
      }} key={JSON.stringify(state?.values ?? state?.ok ?? null)} action={formAction}
      className="grid grid-cols-2 gap-3 sm:grid-cols-6">
      <FocusFirstError state={state} />
      {v.bankTransactionId && <input type="hidden" name="bankTransactionId" value={v.bankTransactionId} />}
      {v.returnTo && <input type="hidden" name="returnTo" value={v.returnTo} />}
      {v.inboxItemId && <input type="hidden" name="inboxItemId" value={v.inboxItemId} />}
      <div id="beleg" className="col-span-2 scroll-mt-24 sm:col-span-6">
        <ReceiptPicker label={hasReceipt ? "Weiteren Beleg hinzufügen" : "Beleg fotografieren oder Datei wählen"} error={e.file} onBusy={setShrinking}
          onPicked={recognize ? (file) => void recognizeNow({ file }) : undefined} large takePending={quick} pickerRef={picker} />
        {recognition && <RecognitionStatus state={recognition} />}
        {state?.values && <p className="mt-1 text-xs text-muted">Falls du einen Beleg gewählt hattest, wähle ihn bitte noch einmal aus.</p>}
      </div>
      <div className="col-span-1 sm:col-span-2">
        <Input label={ku ? "Betrag (€) *" : "Betrag brutto (€) *"} name="gross" inputMode="decimal" defaultValue={v.gross} error={e.gross} placeholder="z. B. 29,90" required
          hint={ku ? "voller Betrag inkl. MwSt." : undefined} badge={found.has("gross") ? "erkannt" : undefined} />
      </div>
      <div className="col-span-1 sm:col-span-2"><Input label="Belegdatum *" type="date" name="date" max={today} defaultValue={v.date} error={e.date} required badge={found.has("date") ? "erkannt" : undefined} /></div>
      {taxMode === "regel" && (
        <div className="col-span-2 sm:col-span-2">
          <Select label="Enthaltene USt." name="vatRate" defaultValue={v.vatRate ?? "19"} badge={found.has("vatRate") ? "erkannt" : undefined}>
            <option value="19">19 %</option><option value="7">7 %</option><option value="0">keine</option>
          </Select>
        </div>
      )}
      <div className={`col-span-2 ${ku ? "sm:col-span-2" : "sm:col-span-3"}`}>
        <Input label="Händler *" name="supplier" list="suppliers" defaultValue={v.supplier} error={e.supplier} placeholder="z. B. Deutsche Bahn" required
          autoComplete="off" onChange={(ev) => onSupplier(ev.target.value)} badge={found.has("supplier") ? "erkannt" : undefined} />
        <datalist id="suppliers">{suppliers.map((s) => <option key={s.name} value={s.name} />)}</datalist>
      </div>
      <div className={`col-span-2 ${ku ? "sm:col-span-6" : "sm:col-span-3"}`}>
        <Select label="Kategorie *" name="euerCategory" value={category} error={e.euerCategory} required hint={categoryHint}
          badge={source?.kind === "ki" ? "erkannt" : source?.kind === "history" || source?.kind === "guess" ? "Vorschlag" : undefined}
          onChange={(ev) => { setCategory(ev.target.value); setSource({ kind: "user" }); }}>
          <option value="" disabled>Kategorie wählen</option>
          {Object.entries(EXPENSE_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </div>
      <div className="col-span-2 sm:col-span-6"><Input label="Wofür?" name="description" defaultValue={v.description} placeholder="z. B. Rückfahrt nach Überführung München" badge={found.has("description") ? "erkannt" : undefined} /></div>
      <div className="col-span-1 sm:col-span-3"><Input label="Bezahlt am (leer = offen)" type="date" name="paidOn" max={today} defaultValue={v.paidOn} error={e.paidOn} badge={found.has("paidOn") ? "erkannt" : undefined} /></div>
      <div className="col-span-1 sm:col-span-3"><Input label="Beleg-Nr. (optional)" name="supplierReference" defaultValue={v.supplierReference} badge={found.has("supplierReference") ? "erkannt" : undefined} /></div>
      {job ? (
        <div className="col-span-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm sm:col-span-6">
          <input type="hidden" name="jobId" value={job.id} />
          <p>Zum Einsatz <Link href={`/einsaetze/${job.id}`} className="link">{job.label}</Link> <span className="text-muted">({job.customer})</span></p>
          {billedOn ? (
            <p className="mt-1">Weiterberechnet: <Link href={billedOn.href} className="link">{billedOn.label}</Link></p>
          ) : job.open ? (
            <Rebill customer={job.customer} checked={rebill} onChange={setRebill} />
          ) : (
            <p className="mt-1 text-neutral-600">Der Einsatz ist schon abgerechnet. Soll der Kunde die Ausgabe trotzdem bezahlen, setze sie als freie Position auf eine neue Rechnung.</p>
          )}
        </div>
      ) : jobs && jobs.length > 0 && (
        pickJob ? (
          <div className="col-span-2 space-y-1 sm:col-span-6">
            <Select label="Gehört zu Einsatz" name="jobId" value={jobId}
              onChange={(ev) => { setJobId(ev.target.value); setRebill(jobs.find((j) => j.id === ev.target.value)?.rebill ?? true); }}>
              <option value="">kein Einsatz</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.label} ({j.customer})</option>)}
            </Select>
            {selected?.open && <Rebill customer={selected.customer} checked={rebill} onChange={setRebill} />}
          </div>
        ) : (
          <div className="col-span-2 sm:col-span-6">
            <button type="button" onClick={() => setPickJob(true)} className="text-sm link">+ Einsatz zuordnen (z. B. Rückfahrt dem Kunden weiterberechnen)</button>
          </div>
        )
      )}
      {state?.error && <p className="col-span-2 text-sm text-red-600 sm:col-span-6">{state.error}</p>}
      {clientError && <p className="col-span-2 text-sm text-red-600 sm:col-span-6">{clientError}</p>}
      {/* iPhone: Speichern unten in der Daumenzone, über der Tab-Leiste */}
      <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-6 max-sm:sticky max-sm:bottom-[calc(53px+env(safe-area-inset-bottom))] max-sm:z-10 max-sm:-mx-4 max-sm:bg-canvas/95 max-sm:px-4 max-sm:py-3 max-sm:backdrop-blur">
        {quick ? (
          <button name="next" value="more" disabled={pending || shrinking} className="btn-primary flex-1 py-2.5 sm:flex-none">{pending ? "Speichert …" : "Speichern"}</button>
        ) : (
          <>
            <PrimaryButton disabled={pending || shrinking}>{pending ? "Speichert …" : submitLabel}</PrimaryButton>
            {allowMore && <SecondaryButton name="next" value="more" disabled={pending || shrinking}>Speichern und nächste</SecondaryButton>}
          </>
        )}
        {secondary}
      </div>
    </form>
  );
}

/** Häkchen fürs Weiterberechnen; der Wert geht als verstecktes Feld mit, damit auch „nein“ ankommt. */
function Rebill({ customer, checked, onChange }: { customer: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="mt-1 flex items-start gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(ev) => onChange(ev.target.checked)} className="mt-0.5" />
      <input type="hidden" name="rebill" value={checked ? "1" : "0"} />
      <span>
        An {customer} weiterberechnen
        <span className="block text-xs text-muted">Kommt beim Abrechnen als eigene Position unter den Einsatz auf die Rechnung.</span>
      </span>
    </label>
  );
}

const SOURCE_LABEL = { einvoice: "aus der E-Rechnung", ki: "von der KI", text: "aus dem PDF", ocr: "per Texterkennung" } as const;
const deDate = (iso: string) => iso.split("-").reverse().join(".");

/** Was die Belegerkennung gefunden hat, damit du weißt, was du prüfen solltest. */
function RecognitionStatus({ state }: { state: RecognitionState }) {
  if (state.status === "running") {
    return (
      <p role="status" className="mt-2 flex items-center gap-2 text-sm text-neutral-600">
        <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-700" />
        Beleg wird gelesen …
      </p>
    );
  }
  const r = state.result;
  const settingsLink = <Link href="/einstellungen/belegerkennung" className="link">Belegerkennung</Link>;
  if (!("source" in r)) {
    return <p role="status" className="mt-2 text-sm text-neutral-600">{r.error} Bitte trag die Werte selbst ein ({settingsLink}).</p>;
  }
  const f = r.fields;
  const found = [
    f.gross && `${f.gross} €`,
    f.date && deDate(f.date),
    f.supplier,
    f.supplierReference && `Nr. ${f.supplierReference}`,
    f.paidOn === "" ? "noch zu bezahlen" : f.paidOn ? "bezahlt" : null,
  ].filter(Boolean);
  return (
    <div role="status" className="mt-2 space-y-1 text-sm">
      {found.length ? (
        <p className="text-neutral-700">
          Übernommen {SOURCE_LABEL[r.source]}: {found.join(" · ")}.{r.source !== "einvoice" && " Bitte kurz prüfen."}
        </p>
      ) : (
        <p className="text-neutral-600">Im Beleg nichts Sicheres gefunden. Bitte trag die Werte selbst ein. Genauer liest die KI-Erkennung ({settingsLink}).</p>
      )}
      {r.note && <Callout tone="warning">{r.note}</Callout>}
    </div>
  );
}
