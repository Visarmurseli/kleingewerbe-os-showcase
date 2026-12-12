"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Input, PrimaryButton, SecondaryButton, Select, Textarea } from "@/components/form";
import type { FormState } from "@/lib/form";
import { FocusFirstError } from "@/components/focus-first-error";
import { IconCheck } from "@/components/icons";

export type MailOption = { value: string; label: string; subject: string; body: string };

export function SendMail({ action, options, defaultTo, xmlAvailable, xmlDefault = false, configured, initialOpen, receiptCount = 0, protocolCount = 0 }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  options: MailOption[];
  defaultTo: string;
  xmlAvailable: boolean;
  /** Kunde hat XRechnung gewählt: XML standardmäßig mitschicken */
  xmlDefault?: boolean;
  configured: boolean;
  initialOpen?: string;
  /** Belege weiterberechneter Ausgaben, die mitgeschickt werden können */
  receiptCount?: number;
  /** Abgeschlossene Übergabeprotokolle der abgerechneten Einsätze */
  protocolCount?: number;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState(initialOpen ?? options[0]?.value ?? "document");
  const opt = options.find((o) => o.value === what) ?? options[0]!;
  const v = state?.values;
  const e = state?.fieldErrors ?? {};

  // Verschickt: Formular zu, Toast nennt Beleg und Empfänger (state.message vom Server).
  useEffect(() => {
    if (!state?.ok) return;
    setOpen(false);
    toast.success(state.message ?? "E-Mail verschickt");
  }, [state?.ok, state?.message]);
  // Neue Mahnung angelegt: gleich diese zum Versand vorschlagen.
  useEffect(() => { if (initialOpen) setWhat(initialOpen); }, [initialOpen]);

  if (!configured) {
    return (
      <p className="text-sm text-neutral-600">
        Um Belege direkt zu verschicken, richte einmal deinen <Link href="/einstellungen/e-mail" className="link">E-Mail-Versand</Link> ein.
      </p>
    );
  }
  if (!open) {
    return (
      <div>
        <SecondaryButton type="button" onClick={() => setOpen(true)}>Per E-Mail senden …</SecondaryButton>
        {state?.ok && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-success">
            <IconCheck width={16} height={16} className="motion-safe:animate-[pop_300ms_var(--ease-out)]" /> E-Mail verschickt.
          </p>
        )}
      </div>
    );
  }
  return (
    <form key={`${what}-${JSON.stringify(v ?? null)}`} action={formAction} className="space-y-3">
      <FocusFirstError state={state} />
      {options.length > 1 ? (
        <Select label="Was soll raus?" name="what" value={what} onChange={(ev) => setWhat(ev.target.value)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      ) : <input type="hidden" name="what" value={what} />}
      <Input label="An" name="to" type="email" required defaultValue={v?.to ?? defaultTo} error={e.to} />
      <Input label="Betreff" name="subject" required defaultValue={v?.subject ?? opt.subject} error={e.subject} />
      <Textarea label="Nachricht" name="body" rows={10} required defaultValue={v?.body ?? opt.body} error={e.body} />
      {xmlAvailable && what === "document" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="attachXml" defaultChecked={v ? v.attachXml === "on" : xmlDefault} /> E-Rechnung (XRechnung-XML) zusätzlich anhängen
        </label>
      )}
      {receiptCount > 0 && what === "document" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="attachReceipts" defaultChecked={v ? v.attachReceipts === "on" : true} />
          {receiptCount === 1 ? "Beleg der weiterberechneten Ausgabe anhängen" : `Belege der weiterberechneten Ausgaben anhängen (${receiptCount})`}
        </label>
      )}
      {protocolCount > 0 && what === "document" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="attachProtocols" defaultChecked={v ? v.attachProtocols === "on" : true} />
          {protocolCount === 1 ? "Übergabeprotokoll anhängen (PDF mit Fotos)" : `Übergabeprotokolle anhängen (${protocolCount} PDFs mit Fotos)`}
        </label>
      )}
      <p className="text-xs text-muted">Das PDF wird automatisch angehängt.</p>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <div className="flex gap-2">
        <PrimaryButton disabled={pending}>{pending ? "Sendet …" : "Jetzt senden"}</PrimaryButton>
        <SecondaryButton type="button" onClick={() => setOpen(false)}>Abbrechen</SecondaryButton>
      </div>
    </form>
  );
}
