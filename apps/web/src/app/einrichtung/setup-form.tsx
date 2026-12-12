"use client";
import Link from "next/link";
import { useActionState } from "react";
import { BankFields, FirmaFields, SteuerFields } from "@/app/(app)/einstellungen/firma/company-form";
import { FocusFirstError } from "@/components/focus-first-error";
import { PrimaryButton } from "@/components/form";
import type { FormState } from "@/lib/form";

const INTRO = [
  "So steht deine Firma als Absender auf Rechnungen. Kontakt und Website kannst du später ergänzen.",
  "Davon hängt ab, ob auf deinen Rechnungen Umsatzsteuer steht. Fehlt die Steuernummer noch, lass das Feld leer.",
  "Damit deine Kunden wissen, wohin sie zahlen. Du kannst sie auch später eintragen.",
];

/** Formular eines Schritts der Einrichtung mit denselben Feldern wie in den Einstellungen. */
export function SetupForm({ step, action, values }: { step: 1 | 2 | 3; action: (s: FormState, f: FormData) => Promise<FormState>; values: Record<string, string> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const p = { e: state?.fieldErrors ?? {}, v: state?.values ?? values };
  return (
    <form key={JSON.stringify(state?.values ?? null)} action={formAction} className="mt-5 space-y-4">
      <FocusFirstError state={state} />
      <p className="text-sm text-muted">{INTRO[step - 1]}</p>
      {step === 1 && <FirmaFields setup {...p} />}
      {step === 2 && <SteuerFields setup {...p} />}
      {step === 3 && <BankFields {...p} />}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <div className="flex items-center justify-between gap-3 pt-2">
        {step > 1 ? <Link href={`/einrichtung?schritt=${step - 1}`} className="text-sm font-medium text-muted hover:text-fg">Zurück</Link> : <span />}
        <div className="flex items-center gap-4">
          {step > 1 && <Link href={step === 3 ? "/" : `/einrichtung?schritt=${step + 1}`} className="text-sm font-medium text-muted hover:text-fg">Später</Link>}
          <PrimaryButton disabled={pending}>{step === 3 ? "Fertig" : "Weiter"}</PrimaryButton>
        </div>
      </div>
    </form>
  );
}
