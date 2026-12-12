"use client";
import { useActionState, useEffect, useState } from "react";
import { Input, PrimaryButton, SecondaryButton } from "@/components/form";
import type { FormState } from "@/lib/form";
import { FocusFirstError } from "@/components/focus-first-error";

export function PaymentForm({ action, openAmount, today, onSaved }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  openAmount: string;
  today: string;
  /** Nach dem Speichern, z. B. Sheet schließen */
  onSaved?: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  useEffect(() => { if (state?.ok) onSaved?.(); }, [state, onSaved]);
  const v = state?.values ?? { paidOn: today, amount: openAmount, note: "" };
  const e = state?.fieldErrors ?? {};
  return (
    <form key={JSON.stringify(state?.values ?? state?.ok ?? null)} action={formAction} className="grid gap-3 sm:grid-cols-6">
      <FocusFirstError state={state} />
      <div className="sm:col-span-2"><Input label="Bezahlt am" type="date" name="paidOn" defaultValue={v.paidOn} max={today} error={e.paidOn} required /></div>
      <div className="sm:col-span-2"><Input label="Betrag (€)" name="amount" inputMode="decimal" defaultValue={v.amount} error={e.amount} required /></div>
      <div className="sm:col-span-2"><Input label="Notiz (optional)" name="note" defaultValue={v.note} placeholder="z. B. Überweisung" /></div>
      {state?.error && <p className="text-sm text-red-600 sm:col-span-6">{state.error}</p>}
      <div className="sm:col-span-6"><PrimaryButton disabled={pending}>Zahlung erfassen</PrimaryButton></div>
    </form>
  );
}

export function CancelButton({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [confirming, setConfirming] = useState(false);
  return (
    <div>
      <form action={formAction} className="flex flex-wrap items-center gap-2">
        {!confirming ? (
          <SecondaryButton type="button" onClick={() => setConfirming(true)}>Stornieren</SecondaryButton>
        ) : (
          <>
            <span className="text-sm">Stornorechnung erstellen?</span>
            <PrimaryButton disabled={pending}>Ja, stornieren</PrimaryButton>
            <SecondaryButton type="button" onClick={() => setConfirming(false)}>Abbrechen</SecondaryButton>
          </>
        )}
      </form>
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
    </div>
  );
}

/**
 * Knopf für eine Server-Action ohne Eingaben, mit Fehlermeldung.
 * Mit `confirm` fragt er vorher nach (für Löschen und andere endgültige Schritte).
 */
export function ActionButton({ action, label, primary, confirm }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  label: string;
  primary?: boolean;
  confirm?: { question: string; confirmLabel: string };
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [asking, setAsking] = useState(false);
  return (
    <div>
      {confirm && !asking ? (
        <SecondaryButton type="button" onClick={() => setAsking(true)}>{label}</SecondaryButton>
      ) : (
        <form action={formAction} className="flex flex-wrap items-center gap-2">
          {confirm ? (
            <>
              <span className="text-sm">{confirm.question}</span>
              <button disabled={pending} className="btn-danger">{confirm.confirmLabel}</button>
              <SecondaryButton type="button" onClick={() => setAsking(false)}>Abbrechen</SecondaryButton>
            </>
          ) : primary ? <PrimaryButton disabled={pending}>{label}</PrimaryButton> : <SecondaryButton disabled={pending}>{label}</SecondaryButton>}
        </form>
      )}
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
    </div>
  );
}
