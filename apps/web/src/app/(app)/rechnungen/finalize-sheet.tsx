"use client";
import Link from "next/link";
import { useActionState } from "react";
import { FocusFirstError } from "@/components/focus-first-error";
import { Input } from "@/components/form";
import { IconCheck } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Callout } from "@/components/states";
import type { FormState } from "@/lib/form";

export type SendInfo = {
  /** E-Mail-Versand eingerichtet */
  configured: boolean;
  to: string;
  subject: string;
  /** Dateiname des Anhangs mit der vorab angezeigten Nummer, z. B. Rechnung-RE-2026-0014.pdf */
  file: string;
  /** Art des Anhangs, z. B. „PDF mit E-Rechnung (ZUGFeRD)“ */
  fileKind: string;
};

/**
 * Sheet „Festschreiben und senden“: Empfänger, Betreff, Anhang, was geprüft ist, und dass es danach endgültig ist.
 * „Nur festschreiben“ für Rechnungen, die per Post gehen. Beide Knöpfe schicken dasselbe Formular, send sagt welcher.
 */
export function FinalizeSheet({ open, onClose, action, quote, info, checks, pdfHref, summary }: {
  open: boolean;
  onClose: () => void;
  action: (s: FormState, f: FormData) => Promise<FormState>;
  quote: boolean;
  info: SendInfo;
  checks: string[];
  pdfHref: string;
  summary: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const v = state?.values;
  const e = state?.fieldErrors ?? {};
  const what = quote ? "das Angebot" : "die Rechnung";

  return (
    <Sheet open={open} onClose={onClose} title={quote ? "Angebot festschreiben und senden" : "Festschreiben und senden"}>
      <p className="-mt-1 mb-4 text-[13px] tabular-nums text-muted">{summary}</p>
      <form action={formAction} className="space-y-4">
        <FocusFirstError state={state} />
        {info.configured ? (
          <>
            <Input label="An" name="to" type="email" autoComplete="off" defaultValue={v?.to ?? info.to} error={e.to} />
            <Input label="Betreff" name="subject" defaultValue={v?.subject ?? info.subject} error={e.subject} />
            <div className="flex items-center gap-3 rounded-md bg-neutral-100 px-3 py-2.5">
              <span className="rounded bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-muted">PDF</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{info.file}</span>
                <span className="block text-[13px] text-muted">{info.fileKind}. Der Text ist deine übliche Vorlage.</span>
              </span>
              <a href={pdfHref} target="_blank" rel="noopener" className="link shrink-0 text-sm">Ansehen</a>
            </div>
          </>
        ) : (
          <Callout>
            Um {what} gleich per E-Mail zu schicken, richte einmal deinen <Link href="/einstellungen/e-mail" className="link">E-Mail-Versand</Link> ein.
            Bis dahin kannst du sie festschreiben und als PDF weitergeben.
          </Callout>
        )}
        {checks.length > 0 && (
          <ul className="space-y-1.5 text-[13px] text-neutral-600">
            {checks.map((c) => (
              <li key={c} className="flex items-center gap-2"><IconCheck width={14} height={14} className="shrink-0 text-success" />{c}</li>
            ))}
          </ul>
        )}
        <p className="text-[13px]">
          Danach ist {what} festgeschrieben und nicht mehr änderbar{quote ? "." : ", nur per Storno."}
        </p>
        {state?.error && <Callout tone="danger" role="alert">{state.error}</Callout>}
        <div className="flex flex-col gap-2">
          {info.configured && (
            <button name="send" value="1" disabled={pending} className="btn-primary py-2.5">
              {pending ? "Einen Moment …" : quote ? "Festschreiben und Angebot senden" : "Festschreiben und senden"}
            </button>
          )}
          <button name="send" value="0" disabled={pending} className={`${info.configured ? "btn-secondary" : "btn-primary"} py-2.5`}>
            {quote ? "Nur festschreiben" : "Nur festschreiben (per Post)"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
