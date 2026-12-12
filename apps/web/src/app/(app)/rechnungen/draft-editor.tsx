"use client";
import { calculateInvoice, checkInvoice, formatEuro, parseDecimal, type TaxMode, type VatRate } from "@kos/core";
import Link from "next/link";
import {
  type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState,
} from "react";
import { toast } from "sonner";
import { Input, Textarea } from "@/components/form";
import { IconAlert, IconCheck, IconClose, IconMore } from "@/components/icons";
import { InvoicePaper } from "@/components/invoice-paper";
import { Menu, type MenuItem } from "@/components/menu";
import { Sheet } from "@/components/sheet";
import { Callout } from "@/components/states";
import type { DocumentInput } from "@/lib/document-text";
import type { FormState } from "@/lib/form";
import type { InvoiceSnapshot } from "@/lib/invoices";
import { FinalizeSheet, type SendInfo } from "./finalize-sheet";
import { LinePicker, type PickItem } from "./line-picker";

export type EditorLine = {
  description: string;
  quantity: number;
  unit: string;
  unitPriceNetCents: number;
  vatRate: number;
  jobId: string | null;
  serviceId: string | null;
  expenseId: string | null;
};
/** Ausgabe zu einem Einsatz (z. B. Rückfahrt-Ticket), die als eigene Position weiterberechnet werden kann. */
export type EditorExpense = {
  expenseId: string;
  jobId: string;
  /** Beim Abrechnen automatisch mit dem Einsatz übernehmen */
  rebill: boolean;
  label: string;
  line: EditorLine;
};
type Row = {
  key: string; description: string; quantity: string; unit: string; price: string; vatRate: number;
  jobId: string | null; serviceId: string | null; expenseId: string | null;
};
type Service = { id: string; name: string; description: string | null; unit: string; priceNetCents: number; vatRate: number };
type Save = { state: "saved" | "pending" | "saving" | "invalid" | "error"; at?: number; error?: string };

const de = (n: number, digits = 2) => n.toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: digits, useGrouping: false });
const euro = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const parseNum = (v: string) => parseDecimal(v) ?? NaN;
const shortDate = (d: string) => d.split("-").reverse().join(".").slice(0, 6);
let counter = 0;
const toRow = (l: EditorLine): Row => ({
  key: `r${++counter}`, description: l.description, quantity: de(l.quantity, 3), unit: l.unit,
  price: euro(l.unitPriceNetCents), vatRate: l.vatRate, jobId: l.jobId, serviceId: l.serviceId, expenseId: l.expenseId,
});
/** „120“ wird beim Verlassen des Felds zu „120,00“ */
const tidyPrice = (r: Row, update: (key: string, patch: Partial<Row>) => void) => {
  const p = parseNum(r.price);
  if (!Number.isNaN(p) && euro(Math.round(p * 100)) !== r.price) update(r.key, { price: euro(Math.round(p * 100)) });
};
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/** Wartezeit nach der letzten Eingabe, bis der Entwurf speichert */
const SAVE_DELAY = 800;

/**
 * Rechnungs- und Angebotseditor (Konzept v3, D1): speichert von selbst, zeigt rechts (ab 1280 px) oder per Umschalter
 * die Rechnung so, wie der Kunde sie bekommt, prüft Pflichtangaben am Ort und schreibt im Sheet fest und sendet.
 */
export function DraftEditor(props: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  finalize: (s: FormState, f: FormData) => Promise<FormState>;
  remove: () => Promise<void>;
  taxMode: TaxMode;
  today: string;
  head: { title: string; sub: ReactNode };
  /** Hinweise unter dem Kopf, z. B. „Aus dem Abo …“ */
  notice?: ReactNode;
  snapshot: InvoiceSnapshot;
  /** Fehlt etwas, das nicht sperrt (z. B. Bankverbindung): Text und Link */
  hints: { text: string; href: string }[];
  send: SendInfo;
  pdfHref: string;
  initial: { serviceFrom: string; serviceTo: string; note: string; lines: EditorLine[] };
  openJobs: (EditorLine & { jobId: string; date: string })[];
  /** Ausgaben zu den Einsätzen dieses Entwurfs oder den offenen Einsätzen des Kunden */
  expenses?: EditorExpense[];
  services: Service[];
  units: readonly string[];
  kind?: "invoice" | "quote";
}) {
  const isQuote = props.kind === "quote";
  const [rows, setRows] = useState<Row[]>(() => props.initial.lines.map(toRow));
  const [serviceFrom, setFrom] = useState(props.initial.serviceFrom);
  const [serviceTo, setTo] = useState(props.initial.serviceTo);
  const [note, setNote] = useState(props.initial.note);
  const [version, setVersion] = useState(0);
  const [save, setSave] = useState<Save>({ state: "saved" });
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [sheet, setSheet] = useState<"finalize" | "delete" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const checkRef = useRef<HTMLElement>(null);
  const focusNext = useRef<string | null>(null);

  const edited = () => setVersion((v) => v + 1);
  const change = (fn: (r: Row[]) => Row[]) => { setRows(fn); edited(); };
  const update = (key: string, patch: Partial<Row>) => change((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) => change((rs) => {
    if (i + d < 0 || i + d >= rs.length) return rs;
    const next = [...rs];
    const [r] = next.splice(i, 1);
    next.splice(i + d, 0, r!);
    return next;
  });

  const expenses = props.expenses ?? [];
  const expenseById = new Map(expenses.map((e) => [e.expenseId, e]));
  const usedJobs = new Set(rows.map((r) => r.jobId).filter(Boolean));
  const usedExpenses = new Set(rows.map((r) => r.expenseId).filter(Boolean));
  const defaultVat = props.taxMode === "kleinunternehmer" ? 0 : 19;
  // Einsatz hinzufügen: Ausgaben, die weiterberechnet werden sollen, kommen gleich darunter mit.
  const addJob = (j: EditorLine & { jobId: string }) => change((rs) => {
    const taken = new Set(rs.map((r) => r.expenseId));
    return [...rs, toRow(j), ...expenses.filter((e) => e.jobId === j.jobId && e.rebill && !taken.has(e.expenseId)).map((e) => toRow(e.line))];
  });
  const addFree = (text: string) => {
    const row = toRow({ description: text, quantity: 1, unit: "Stk", unitPriceNetCents: 0, vatRate: defaultVat, jobId: null, serviceId: null, expenseId: null });
    const mobile = window.matchMedia("(max-width: 639px)").matches;
    focusNext.current = `${row.key}${mobile ? "-m" : ""}-${text ? "preis" : "text"}`;
    change((rs) => [...rs, row]);
    if (mobile) setEditing(row.key);
  };
  // Einsatz entfernen: seine Ausgaben gehen mit, sonst stünde die Rückfahrt ohne die Fahrt auf der Rechnung. Rückgängig per Toast.
  const removeRow = (r: Row) => {
    const before = rows;
    change((rs) => rs.filter((x) => x.key !== r.key && !(r.jobId && x.expenseId && expenseById.get(x.expenseId)?.jobId === r.jobId)));
    setEditing(null);
    toast("Position entfernt", { action: { label: "Rückgängig", onClick: () => change(() => before) } });
  };

  const picks: PickItem[] = [
    ...props.openJobs.filter((j) => !usedJobs.has(j.jobId)).map((j) => ({
      key: `j${j.jobId}`, group: "Offene Einsätze", label: j.description.split("\n")[0]!, meta: shortDate(j.date),
      cents: Math.round(j.quantity * j.unitPriceNetCents), pick: () => addJob(j),
    })),
    ...props.services.map((s) => ({
      key: `s${s.id}`, group: "Leistungen", label: s.name, meta: s.unit, cents: s.priceNetCents,
      pick: () => change((rs) => [...rs, toRow({
        description: s.description ? `${s.name}\n${s.description}` : s.name, quantity: 1, unit: s.unit,
        unitPriceNetCents: s.priceNetCents, vatRate: props.taxMode === "kleinunternehmer" ? 0 : s.vatRate, jobId: null, serviceId: s.id, expenseId: null,
      })]),
    })),
    // Ausgaben zu Einsätzen auf diesem Entwurf, die (noch) nicht als Position dastehen
    ...expenses.filter((e) => usedJobs.has(e.jobId) && !usedExpenses.has(e.expenseId)).map((e) => ({
      key: `e${e.expenseId}`, group: "Ausgaben zum Weiterberechnen", label: e.label, meta: "Beleg",
      cents: e.line.unitPriceNetCents, pick: () => change((rs) => [...rs, toRow(e.line)]),
    })),
  ];

  const parsed = rows.map((r) => ({ q: parseNum(r.quantity), p: parseNum(r.price) }));
  const rowProblem = (r: Row, i: number) =>
    r.description.trim() === "" ? "Beschreibung fehlt"
      : Number.isNaN(parsed[i]!.q) || parsed[i]!.q === 0 ? "Menge prüfen"
        : Number.isNaN(parsed[i]!.p) || parsed[i]!.p < 0 ? "Preis prüfen" : null;
  const problems = rows.map(rowProblem);
  const firstProblem = problems.findIndex(Boolean);
  const valid = firstProblem === -1 && !(serviceFrom && serviceTo && serviceFrom > serviceTo);
  const totals = useMemo(
    () => calculateInvoice(rows.map((r, i) => ({
      description: r.description, unit: r.unit, quantity: parsed[i]!.q || 0,
      unitPriceNet: Math.round((parsed[i]!.p || 0) * 100), vatRate: r.vatRate as VatRate,
    })), props.taxMode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, props.taxMode],
  );
  const payload: EditorLine[] = rows.map((r, i) => ({
    description: r.description.trim(), quantity: parsed[i]!.q, unit: r.unit.trim(),
    unitPriceNetCents: Math.round(parsed[i]!.p * 100), vatRate: r.vatRate, jobId: r.jobId, serviceId: r.serviceId, expenseId: r.expenseId,
  }));

  // --- Speichern: SAVE_DELAY nach der letzten Eingabe, nacheinander (nie zwei gleichzeitig), beim Verlassen sofort ---
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef<FormData | null>(null);
  const seq = useRef(0);
  const { action } = props;
  const queue = useCallback((fd: FormData) => {
    const my = ++seq.current;
    setSave((s) => ({ ...s, state: "saving" }));
    chain.current = chain.current.then(async () => {
      let r: FormState;
      try { r = await action(undefined, fd); } catch { r = { error: "Keine Verbindung zum Server." }; }
      if (my !== seq.current) return;
      const error = r?.error ?? Object.values(r?.fieldErrors ?? {})[0];
      setSave(error ? { state: "error", error } : { state: "saved", at: Date.now() });
    });
  }, [action]);
  const fire = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (latest.current) queue(latest.current);
    latest.current = null;
  }, [queue]);

  useEffect(() => {
    if (version === 0) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    latest.current = null;
    if (!valid) { setSave((s) => ({ ...s, state: "invalid" })); return; }
    const fd = new FormData();
    fd.set("lines", JSON.stringify(payload));
    fd.set("serviceFrom", serviceFrom);
    fd.set("serviceTo", serviceTo);
    fd.set("note", note);
    latest.current = fd;
    setSave((s) => ({ ...s, state: "pending" }));
    timer.current = setTimeout(fire, SAVE_DELAY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  // Seite verlassen (Link): Ausstehendes sofort speichern. Fenster schließen: Browser fragt nach.
  useEffect(() => () => { if (timer.current) fire(); }, [fire]);
  const busy = save.state === "pending" || save.state === "saving" || save.state === "error" || save.state === "invalid";
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  // Neue freie Position: Fokus in ihr erstes Feld
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });
  // N: „Position hinzufügen“ (statt „Neue Rechnung“ wie sonst in dieser Liste)
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.key !== "n" && e.key !== "N") || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setView("edit");
      picker.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // --- Prüfung: dieselbe wie beim Festschreiben, hier schon während der Eingabe ---
  const issues = isQuote
    ? [
        ...(rows.length === 0 || totals.gross <= 0 ? [{ message: "Das Angebot braucht mindestens eine Position mit Betrag." }] : []),
        ...(!props.snapshot.seller.street || !props.snapshot.seller.postalCode || !props.snapshot.seller.city
          ? [{ message: "Deine Firmenanschrift ist unvollständig.", href: "/einstellungen/firma" }] : []),
      ]
    : checkInvoice({
        taxMode: props.taxMode, seller: props.snapshot.seller, buyer: props.snapshot.buyer, gross: totals.gross, lineCount: rows.length,
        issueDate: props.today, serviceFrom: serviceFrom || null, today: props.today,
      });
  const blocked = issues.length > 0 || !valid;
  const why = !valid ? `Position ${firstProblem + 1}: ${problems[firstProblem] ?? "Leistungszeitraum prüfen"}` : issues[0]?.message;
  const seller = props.snapshot.seller;
  const checks = [
    !isQuote && props.snapshot.buyer.street ? "Anschrift des Kunden vollständig" : null,
    !isQuote && (seller.taxNumber || seller.vatId) ? `${seller.taxNumber ? "Steuernummer" : "USt-IdNr."} steht auf der Rechnung` : null,
    props.taxMode === "kleinunternehmer" ? "Hinweis § 19 UStG steht auf der Rechnung" : "Umsatzsteuer ist ausgewiesen",
  ].filter((x): x is string => Boolean(x));

  const openFinalize = async () => {
    if (blocked) {
      toast.error(why ?? "Bitte die Hinweise prüfen.");
      setView("edit");
      checkRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    fire();
    await chain.current;
    setSheet("finalize");
  };

  // --- Vorschau: derselbe HTML-Nachbau wie auf der Rechnungsseite, aus dem aktuellen Stand ---
  const preview: DocumentInput = useDeferredValue({
    kind: isQuote ? "quote" : "invoice", draft: true, number: null, issueDate: null, dueDate: null,
    serviceFrom: serviceFrom || null, serviceTo: serviceTo || serviceFrom || null,
    netCents: totals.net, vatCents: totals.vat, grossCents: totals.gross, note: note.trim() || null, snapshot: props.snapshot,
    lines: rows.map((r, i) => ({
      position: i + 1, description: r.description, quantity: parsed[i]!.q || 0, unit: r.unit,
      unitPriceNetCents: Math.round((parsed[i]!.p || 0) * 100), vatRate: r.vatRate, lineNetCents: totals.lines[i]?.lineNet ?? 0,
    })),
  });

  const menu: MenuItem[] = [
    { href: props.pdfHref, label: "PDF ansehen", file: true },
    { label: "Entwurf löschen …", onSelect: () => setSheet("delete") },
  ];
  const finalizeLabel = isQuote ? "Angebot senden …" : "Festschreiben und senden …";
  const summary = `${isQuote ? "Angebot" : "Rechnung"} ${props.send.file.replace(/^\w+-|\.pdf$/g, "")} · ${props.head.title} · ${formatEuro(totals.gross)}`;
  const editRow = rows.find((r) => r.key === editing);
  const editIndex = rows.findIndex((r) => r.key === editing);

  return (
    <div>
      <header className="flex items-start justify-between gap-x-4 gap-y-3 md:flex-wrap md:items-end md:gap-x-6">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium text-neutral-600">
            {isQuote ? "Angebotsentwurf" : "Rechnungsentwurf"} <span aria-hidden="true">·</span> <SaveStatus save={save} />
          </p>
          <h1 className="page-title mt-1">{props.head.title}</h1>
          <p className="mt-1 text-sm text-neutral-600">{props.head.sub}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-primary hidden md:inline-flex" aria-disabled={blocked || undefined}
            aria-describedby={blocked ? "editor-why" : undefined} onClick={openFinalize}>{finalizeLabel}</button>
          <Menu items={menu} label="Weitere Aktionen" className="btn-secondary size-9 px-0"><IconMore width={18} height={18} /></Menu>
        </div>
      </header>
      {blocked && <p id="editor-why" className="sr-only">Gesperrt: {why}</p>}
      {props.notice && <div className="mt-4 space-y-3">{props.notice}</div>}

      <div role="group" aria-label="Ansicht" className="mt-4 grid grid-cols-2 gap-0.5 rounded-[10px] bg-neutral-100 p-0.5 ring-1 ring-black/5 xl:hidden">
        {(["edit", "preview"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
            className="rounded-[8px] py-1.5 text-sm font-medium text-neutral-700 transition-[background-color,color,box-shadow] duration-(--dur-fast) aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-card">
            {v === "edit" ? "Bearbeiten" : "Vorschau"}
          </button>
        ))}
      </div>

      <div className="mt-4 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className={`min-w-0 space-y-4 ${view === "edit" ? "" : "max-xl:hidden"}`}>
          <section className="card p-5" aria-label="Leistung">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Input label="Leistung von" type="date" value={serviceFrom} onChange={(e) => { setFrom(e.target.value); edited(); }} />
              <Input label="bis" type="date" value={serviceTo} min={serviceFrom || undefined} onChange={(e) => { setTo(e.target.value); edited(); }}
                error={serviceFrom && serviceTo && serviceFrom > serviceTo ? "Liegt vor dem Beginn" : undefined} />
              <div className="col-span-2 text-sm sm:col-span-1">
                <span className="font-medium text-neutral-600">{isQuote ? "Angebotsdatum" : "Rechnungsdatum"}</span>
                <p className="mt-1.5 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-muted">beim Festschreiben</p>
              </div>
            </div>
          </section>

          <section className="card px-5 pb-5 pt-4" aria-labelledby="positionen">
            <h2 id="positionen" className="text-[1.0625rem] font-semibold">Positionen</h2>
            {rows.length === 0 && <p className="mt-3 text-sm text-neutral-600">Noch keine Positionen. Füge unten Einsätze, Leistungen oder eine freie Position hinzu.</p>}
            <Lines rows={rows} totals={totals.lines} problems={problems} touched={touched} taxMode={props.taxMode}
              expenseById={expenseById} update={update} move={move} remove={removeRow} onEdit={setEditing}
              onTouch={(k) => setTouched((t) => (t.has(k) ? t : new Set(t).add(k)))}
              onEnterLast={() => addFree("")} setRows={(fn) => change(fn)} />
            <div className="mt-3">
              <LinePicker items={picks} onFree={addFree} inputRef={picker} />
              <p className="mt-2 hidden text-xs text-muted sm:block">Leistung, Einsatz, Ausgabe oder frei. Ziehen am Griff oder Alt + ↑ ↓ ändert die Reihenfolge.</p>
            </div>
            <datalist id="units">{props.units.map((u) => <option key={u} value={u} />)}</datalist>
          </section>

          <section className="card p-5" aria-label="Schlusstext">
            <Textarea label="Schlusstext (optional)" rows={2} value={note} onChange={(e) => { setNote(e.target.value); edited(); }}
              placeholder="z. B. Vielen Dank für den Auftrag!" />
          </section>

          <section ref={checkRef} aria-label="Prüfung und Summe" className="card scroll-mt-24 p-5 shadow-raised md:sticky md:bottom-4 md:z-10">
            {(issues.length > 0 || props.hints.length > 0) && (
              <div className="mb-4 space-y-2">
                {issues.map((i) => (
                  <Callout key={i.message} tone="warning">
                    {i.message}
                    {"href" in i && i.href && <> <Link href={i.href} className="link whitespace-nowrap">In den Firmendaten eintragen ›</Link></>}
                  </Callout>
                ))}
                {props.hints.map((h) => (
                  <Callout key={h.text}>{h.text} <Link href={h.href} className="link whitespace-nowrap">Eintragen ›</Link></Callout>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div className="text-[13px] text-muted">
                <p>{rows.length === 1 ? "1 Position" : `${rows.length} Positionen`}</p>
                {props.taxMode === "regel"
                  ? <p className="tabular-nums">Netto {formatEuro(totals.net)}{totals.breakdown.filter((b) => b.rate > 0).map((b) => ` · USt. ${b.rate} % ${formatEuro(b.vat)}`).join("")}</p>
                  : <p>{totals.notes[0]}</p>}
              </div>
              <p className="text-2xl font-semibold tabular-nums tracking-tight">Gesamt {formatEuro(totals.gross)}</p>
            </div>
          </section>
        </div>

        <aside className={`xl:sticky xl:top-6 ${view === "preview" ? "" : "max-xl:hidden"}`} aria-label="Vorschau">
          <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
            <span className="text-muted">So sieht der Kunde {isQuote ? "das Angebot" : "die Rechnung"}</span>
            <a href={props.pdfHref} target="_blank" rel="noopener" className="link font-medium" onClick={fire}>PDF ansehen</a>
          </div>
          <div aria-hidden="true">
            <InvoicePaper input={preview} className="rounded-lg shadow-card ring-1 ring-black/5" />
          </div>
        </aside>
      </div>

      {/* iPhone: Summe und Hauptaktion unten, statt der Tab-Leiste */}
      <div data-editor-bar className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-neutral-200 bg-surface px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 md:hidden print:hidden">
        <div className="min-w-0">
          <p className="text-[13px] text-muted">Gesamt · {rows.length === 1 ? "1 Position" : `${rows.length} Positionen`}</p>
          <p className="text-[1.0625rem] font-semibold tabular-nums">{formatEuro(totals.gross)}</p>
        </div>
        <button type="button" className="btn-primary py-2.5" aria-disabled={blocked || undefined} onClick={openFinalize}>
          {isQuote ? "Senden …" : "Festschreiben …"}
        </button>
      </div>

      {editRow && (
        <Sheet open onClose={() => setEditing(null)} title={`Position ${editIndex + 1}`}>
          <LineFields row={editRow} index={editIndex} problem={touched.has(editRow.key) ? problems[editIndex] : null} taxMode={props.taxMode}
            update={update} onTouch={() => setTouched((t) => new Set(t).add(editRow.key))} />
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" className="btn-primary flex-1 py-2.5" onClick={() => setEditing(null)}>Fertig</button>
            <button type="button" className="btn-secondary py-2.5" disabled={editIndex === 0} onClick={() => move(editIndex, -1)} aria-label="Nach oben">↑</button>
            <button type="button" className="btn-secondary py-2.5" disabled={editIndex === rows.length - 1} onClick={() => move(editIndex, 1)} aria-label="Nach unten">↓</button>
          </div>
          <button type="button" className="mt-3 w-full rounded-md py-2.5 text-sm font-medium text-red-700 hover:bg-red-50" onClick={() => removeRow(editRow)}>
            Position entfernen
          </button>
        </Sheet>
      )}
      <FinalizeSheet open={sheet === "finalize"} onClose={() => setSheet(null)} action={props.finalize} quote={isQuote}
        info={props.send} checks={checks} pdfHref={props.pdfHref} summary={summary} />
      <Sheet open={sheet === "delete"} onClose={() => setSheet(null)} title="Entwurf löschen">
        <p className="mb-4 text-sm text-neutral-600">
          Der Entwurf verschwindet ganz. Einsätze und Ausgaben darauf sind danach wieder offen und können auf eine andere Rechnung.
        </p>
        <form action={props.remove}><button className="btn-danger w-full py-2.5">Entwurf löschen</button></form>
      </Sheet>
    </div>
  );
}

/** „✓ Gespeichert vor 3 s“, „Speichert …“ oder warum nicht. Nur der Zustand wird angesagt, nicht jede Sekunde. */
function SaveStatus({ save }: { save: Save }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (save.state !== "saved" || !save.at) return;
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [save.state, save.at]);
  const ago = save.at ? Math.round((Date.now() - save.at) / 1000) : null;
  const when = ago == null ? "" : ago < 5 ? "gerade eben" : ago < 60 ? `vor ${Math.floor(ago / 5) * 5} s` : `vor ${Math.floor(ago / 60)} min`;
  if (save.state === "error" || save.state === "invalid") {
    return (
      <span role="status" className="inline-flex items-center gap-1 text-warning">
        <IconAlert width={14} height={14} />
        {save.state === "error" ? `Nicht gespeichert: ${save.error}` : "Noch nicht gespeichert, Angaben unvollständig"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      {save.state === "saved" && <IconCheck width={14} height={14} className="text-success" />}
      <span role="status">{save.state === "saved" ? "Gespeichert" : "Speichert …"}</span>
      {save.state === "saved" && when && <span aria-hidden="true">{when}</span>}
    </span>
  );
}

const cell = "w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm transition-[border-color,box-shadow,background-color] hover:border-neutral-300 focus:border-focus focus:bg-surface focus:outline-none focus:ring-4 focus:ring-focus/15 aria-[invalid=true]:border-red-500";

/** Positionen: am Desktop als Tabelle zum direkten Tippen, auf dem iPhone als Liste (Tippen öffnet das Sheet, Wischen entfernt). */
function Lines({ rows, totals, problems, touched, taxMode, expenseById, update, move, remove, onEdit, onTouch, onEnterLast, setRows }: {
  rows: Row[];
  totals: { lineNet: number }[];
  problems: (string | null)[];
  touched: Set<string>;
  taxMode: TaxMode;
  expenseById: Map<string, EditorExpense>;
  update: (key: string, patch: Partial<Row>) => void;
  move: (i: number, d: -1 | 1) => void;
  remove: (r: Row) => void;
  onEdit: (key: string) => void;
  onTouch: (key: string) => void;
  onEnterLast: () => void;
  setRows: (fn: (r: Row[]) => Row[]) => void;
}) {
  const vat = taxMode === "regel";
  const cols = vat
    ? "grid-cols-[1rem_minmax(0,1fr)_3.25rem_5.25rem_5.5rem_4.25rem_5.5rem_1.75rem]"
    : "grid-cols-[1rem_minmax(0,1fr)_3.25rem_5.25rem_5.5rem_5.5rem_1.75rem]";
  const refs = useRef(new Map<string, HTMLLIElement>());
  const [dragging, setDragging] = useState<string | null>(null);

  // Ziehen am Griff: die Zeile wandert dorthin, wo der Zeiger gerade über der Mitte einer anderen steht
  const dragMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    const from = rows.findIndex((r) => r.key === dragging);
    const to = rows.findIndex((r) => {
      const b = refs.current.get(r.key)?.getBoundingClientRect();
      return b && e.clientY >= b.top && e.clientY <= b.bottom;
    });
    if (to === -1 || to === from) return;
    setRows((rs) => {
      const next = [...rs];
      const [r] = next.splice(from, 1);
      next.splice(to, 0, r!);
      return next;
    });
  };
  // Alt + ↑ ↓ in einer Zeile, am Griff auch ohne Alt
  const rowKey = (i: number, plain = false) => (e: KeyboardEvent<HTMLElement>) => {
    if ((e.altKey || plain) && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const target = e.target as HTMLElement;
      move(i, e.key === "ArrowUp" ? -1 : 1);
      requestAnimationFrame(() => target.focus());
    }
  };
  const enterAdds = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (i === rows.length - 1) onEnterLast();
    }
  };

  if (rows.length === 0) return null;
  return (
    <>
      <div className={`mt-3 hidden ${cols} items-end gap-x-1.5 border-b border-neutral-200 pb-2 text-xs font-medium text-muted sm:grid`} aria-hidden="true">
        <span /><span className="px-2">Beschreibung</span><span className="px-2 text-right">Menge</span><span className="px-2">Einheit</span>
        <span className="px-2 text-right">{vat ? "Preis netto" : "Preis"}</span>{vat && <span className="px-2">USt.</span>}
        <span className="text-right">Summe</span><span />
      </div>
      <ol className="divide-y divide-neutral-100 max-sm:mt-3 max-sm:overflow-hidden max-sm:rounded-xl max-sm:border max-sm:border-neutral-200">
        {rows.map((r, i) => {
          const bad = touched.has(r.key) ? problems[i] : null;
          const n = i + 1;
          return (
            <li key={r.key} ref={(el) => { if (el) refs.current.set(r.key, el); else refs.current.delete(r.key); }}
              className={dragging === r.key ? "relative z-10 bg-surface shadow-raised" : undefined}>
              <div className={`hidden ${cols} items-start gap-x-1.5 py-2 sm:grid`} onKeyDown={rowKey(i)}>
                <button type="button" aria-label={`Position ${n} verschieben (Alt + Pfeil hoch oder runter)`}
                  className="mt-1.5 flex h-6 cursor-grab touch-none items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 active:cursor-grabbing"
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDragging(r.key); }}
                  onPointerMove={dragMove} onPointerUp={() => setDragging(null)} onPointerCancel={() => setDragging(null)}
                  onKeyDown={(e) => { e.stopPropagation(); rowKey(i, true)(e); }}>
                  <Grip />
                </button>
                <div>
                  <textarea id={`${r.key}-text`} aria-label={`Beschreibung Position ${n}`} rows={Math.max(1, r.description.split("\n").length)}
                    value={r.description} onChange={(e) => update(r.key, { description: e.target.value })} onBlur={() => onTouch(r.key)}
                    aria-invalid={bad === "Beschreibung fehlt" || undefined} className={`${cell} resize-none [field-sizing:content]`} />
                  {r.jobId && <p className="px-2 text-xs text-muted">aus Einsatz</p>}
                  {r.expenseId && <ExpenseHint row={r} expense={expenseById.get(r.expenseId)} onTake={(price) => update(r.key, { price })} />}
                  {bad && <p data-field-error className="px-2 text-xs text-red-600">{bad}</p>}
                </div>
                <input aria-label={`Menge Position ${n}`} inputMode="decimal" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })}
                  onBlur={() => onTouch(r.key)} onKeyDown={enterAdds(i)} aria-invalid={bad === "Menge prüfen" || undefined} className={`${cell} text-right tabular-nums`} />
                <input aria-label={`Einheit Position ${n}`} list="units" value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })}
                  onKeyDown={enterAdds(i)} className={cell} />
                <input id={`${r.key}-preis`} aria-label={`Preis Position ${n}`} inputMode="decimal" value={r.price} onChange={(e) => update(r.key, { price: e.target.value })}
                  onBlur={() => { onTouch(r.key); tidyPrice(r, update); }} onKeyDown={enterAdds(i)} onFocus={(e) => e.target.select()}
                  aria-invalid={bad === "Preis prüfen" || undefined} className={`${cell} text-right tabular-nums`} />
                {vat && (
                  <select aria-label={`USt. Position ${n}`} value={r.vatRate} onChange={(e) => update(r.key, { vatRate: Number(e.target.value) })} className={cell}>
                    <option value={19}>19 %</option><option value={7}>7 %</option><option value={0}>0 %</option>
                  </select>
                )}
                <span className="py-1.5 text-right text-sm tabular-nums">{formatEuro(totals[i]?.lineNet ?? 0)}</span>
                <button type="button" aria-label={`Position ${n} entfernen`} onClick={() => remove(r)}
                  className="mt-1 grid size-7 place-items-center rounded-md text-neutral-400 hover:bg-red-50 hover:text-red-700">
                  <IconClose width={14} height={14} />
                </button>
              </div>
              <MobileRow row={r} n={n} net={totals[i]?.lineNet ?? 0} bad={problems[i] ?? null} onEdit={() => onEdit(r.key)} onRemove={() => remove(r)} />
            </li>
          );
        })}
      </ol>
    </>
  );
}

const SWIPE = 88;

/** Zeile auf dem iPhone: Tippen öffnet das Sheet, nach links wischen zeigt „Entfernen“ (wie im Eingang). */
function MobileRow({ row: r, n, net, bad, onEdit, onRemove }: {
  row: Row; n: number; net: number; bad: string | null; onEdit: () => void; onRemove: () => void;
}) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; base: number; active: boolean } | null>(null);
  const moved = useRef(false);
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== "touch") return;
    drag.current = { x: e.clientX, y: e.clientY, base: dx, active: false };
    moved.current = false;
  };
  const movePtr = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    if (!d.active) {
      if (Math.abs(mx) < 8) return;
      if (Math.abs(e.clientY - d.y) > Math.abs(mx)) { drag.current = null; return; }
      d.active = true;
      moved.current = true;
      setDragging(true);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetischer Zeiger */ }
    }
    setDx(Math.max(-SWIPE - 24, Math.min(0, d.base + mx)));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    setDragging(false);
    setDx((x) => (x < -SWIPE / 2 ? -SWIPE : 0));
  };
  const first = r.description.trim() || "Ohne Beschreibung";
  return (
    <div className="relative overflow-x-clip sm:hidden">
      <button type="button" tabIndex={dx ? 0 : -1} aria-label={`Position ${n} entfernen`} onClick={() => { setDx(0); onRemove(); }}
        className={`absolute inset-y-0 right-0 w-[88px] bg-danger-strong text-sm font-medium text-white transition-opacity duration-(--dur-fast) ${dx || dragging ? "opacity-100" : "opacity-0"}`}>
        Entfernen
      </button>
      <button type="button" onClick={(e) => { if (moved.current || dx) { e.preventDefault(); moved.current = false; setDx(0); return; } onEdit(); }}
        onPointerDown={down} onPointerMove={movePtr} onPointerUp={up} onPointerCancel={up}
        className={`relative flex w-full touch-pan-y items-start gap-3 bg-surface px-4 py-3 text-left ${dragging ? "" : "transition-[translate] duration-(--dur-base) ease-drawer"}`}
        style={dx ? { translate: `${dx}px 0` } : undefined}>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 whitespace-pre-line text-sm">{first}</span>
          <span className={`block text-[13px] ${bad ? "text-red-600" : "text-muted"}`}>
            {bad ?? `${r.quantity} × ${r.unit} à ${r.price}`}
          </span>
        </span>
        <span className="text-sm font-medium tabular-nums">{euro(net)}</span>
      </button>
    </div>
  );
}

/** Felder einer Position im Sheet (iPhone) */
function LineFields({ row: r, index, problem, taxMode, update, onTouch }: {
  row: Row; index: number; problem: string | null | undefined; taxMode: TaxMode;
  update: (key: string, patch: Partial<Row>) => void; onTouch: () => void;
}) {
  return (
    <div className="space-y-3">
      <Textarea id={`${r.key}-m-text`} label="Beschreibung" rows={3} value={r.description} onChange={(e) => update(r.key, { description: e.target.value })}
        onBlur={onTouch} error={problem === "Beschreibung fehlt" ? problem : undefined} />
      <div className="grid grid-cols-2 gap-3">
        <Input label="Menge" inputMode="decimal" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })}
          onBlur={onTouch} error={problem === "Menge prüfen" ? problem : undefined} />
        <Input label="Einheit" list="units" value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })} />
        <Input id={`${r.key}-m-preis`} label={taxMode === "regel" ? "Preis netto (€)" : "Preis (€)"} inputMode="decimal" value={r.price}
          onChange={(e) => update(r.key, { price: e.target.value })} onBlur={() => { onTouch(); tidyPrice(r, update); }} error={problem === "Preis prüfen" ? problem : undefined} />
        {taxMode === "regel" && (
          <label className="block text-sm">
            <span className="font-medium text-neutral-600">USt.</span>
            <select value={r.vatRate} onChange={(e) => update(r.key, { vatRate: Number(e.target.value) })}
              className="mt-1.5 block w-full rounded-md border border-neutral-300 bg-surface px-3 py-2 text-sm">
              <option value={19}>19 %</option><option value={7}>7 %</option><option value={0}>0 %</option>
            </select>
          </label>
        )}
      </div>
      <p className="sr-only">Position {index + 1}</p>
    </div>
  );
}

function Grip() {
  return (
    <svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true" fill="currentColor">
      {[2, 7, 12].flatMap((y) => [<circle key={`a${y}`} cx="2.5" cy={y} r="1.3" />, <circle key={`b${y}`} cx="7.5" cy={y} r="1.3" />])}
    </svg>
  );
}

/** Hinweis unter einer weiterberechneten Ausgabe; bietet den neuen Betrag an, wenn die Ausgabe inzwischen geändert wurde. */
function ExpenseHint({ row, expense, onTake }: { row: Row; expense?: EditorExpense; onTake: (price: string) => void }) {
  const current = expense ? euro(expense.line.unitPriceNetCents) : null;
  const price = parseNum(row.price);
  const differs = current !== null && !Number.isNaN(price) && Math.round(price * 100) !== expense!.line.unitPriceNetCents;
  return (
    <p className="flex flex-wrap items-center gap-x-2 px-2 text-xs text-muted">
      <span>weiterberechnete Ausgabe</span>
      <Link href={`/ausgaben/${row.expenseId}`} target="_blank" className="link">Beleg ansehen</Link>
      {differs && (
        <span className="text-amber-700">
          Die Ausgabe hat jetzt {current} €.{" "}
          <button type="button" onClick={() => onTake(current!)} className="link">Übernehmen</button>
        </span>
      )}
    </p>
  );
}
