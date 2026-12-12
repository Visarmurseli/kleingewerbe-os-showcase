"use client";
import { DEADLINE_KINDS } from "@kos/core";
import { useActionState, useRef, useState } from "react";
import { FocusFirstError } from "@/components/focus-first-error";
import { Input, Panel, PrimaryButton, Select, Textarea } from "@/components/form";
import type { FormState } from "@/lib/form";
import { DEADLINE_PRESETS } from "./schema";
import { Callout } from "@/components/states";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function DeadlineForm({ action, values, presets }: { action: Action; values: Record<string, string>; presets?: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const e = state?.fieldErrors ?? {};
  const v = state?.values ?? values;
  const ref = useRef<HTMLFormElement>(null);
  const [hint, setHint] = useState<string | null>(null);
  const set = (name: string, value: string) => {
    const el = ref.current?.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
    if (el) el.value = value;
  };
  const apply = (p: (typeof DEADLINE_PRESETS)[number]) => {
    set("title", p.title); set("kind", p.kind); set("noticeMonths", String(p.noticeMonths)); set("repeatMonths", String(p.repeatMonths));
    setHint("hint" in p ? p.hint : null);
    (ref.current?.elements.namedItem("dueOn") as HTMLInputElement | null)?.focus();
  };

  return (
    <form ref={ref} key={JSON.stringify(state?.values ?? null)} action={formAction} className="space-y-4">
      <FocusFirstError state={state} />
      <Panel title="Frist">
        {presets && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-neutral-600">Vorlage:</span>
            {DEADLINE_PRESETS.map((p) => (
              <button key={p.label} type="button" onClick={() => apply(p)} className="rounded-full border border-neutral-300 px-3 py-0.5 hover:bg-neutral-50">{p.label}</button>
            ))}
          </div>
        )}
        {hint && <Callout tone="warning" className="mb-3">{hint}</Callout>}
        <div className="grid gap-3 sm:grid-cols-6">
          <div className="sm:col-span-4"><Input label="Bezeichnung *" name="title" required defaultValue={v.title ?? ""} error={e.title} placeholder="z. B. Kfz-Versicherung HUK" /></div>
          <div className="sm:col-span-2">
            <Select label="Art" name="kind" defaultValue={v.kind ?? "versicherung"} error={e.kind}>
              {Object.entries(DEADLINE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </div>
          <div className="sm:col-span-2"><Input label="Läuft bis / fällig am *" name="dueOn" type="date" required defaultValue={v.dueOn ?? ""} error={e.dueOn} /></div>
          <div className="sm:col-span-2">
            <Select label="Kündigungsfrist" name="noticeMonths" defaultValue={v.noticeMonths ?? "0"} error={e.noticeMonths}>
              <option value="0">keine</option>
              {[1, 2, 3, 6, 12].map((m) => <option key={m} value={m}>{m === 1 ? "1 Monat" : `${m} Monate`} vorher</option>)}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Select label="Wiederholt sich" name="repeatMonths" defaultValue={v.repeatMonths ?? "12"} error={e.repeatMonths}>
              <option value="0">einmalig</option>
              <option value="1">monatlich</option>
              <option value="3">vierteljährlich</option>
              <option value="6">halbjährlich</option>
              <option value="12">jährlich</option>
              <option value="24">alle 2 Jahre</option>
            </Select>
          </div>
          <div className="sm:col-span-2"><Input label="Erinnern (Tage vorher)" name="remindDays" inputMode="numeric" defaultValue={v.remindDays ?? "30"} error={e.remindDays} /></div>
          <div className="sm:col-span-6"><Textarea label="Notiz" name="note" rows={2} defaultValue={v.note ?? ""} error={e.note} placeholder="z. B. Vertragsnummer, Kündigung per Mail an …" /></div>
        </div>
      </Panel>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <PrimaryButton disabled={pending}>Speichern</PrimaryButton>
    </form>
  );
}
