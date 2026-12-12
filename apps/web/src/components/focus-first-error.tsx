"use client";
import { useEffect, useRef } from "react";
import type { FormState } from "@/lib/form";

/**
 * Nach dem Speichern mit Fehlern zum ersten markierten Feld springen und es fokussieren.
 * Sonst steht man unten am Knopf und muss das rote Feld weiter oben erst suchen.
 * Gehört als Kind in das <form>.
 */
export function FocusFirstError({ state }: { state: FormState }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!state?.fieldErrors || Object.keys(state.fieldErrors).length === 0) return;
    const form = ref.current?.closest("form");
    const field = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (field) {
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: "center" });
    } else {
      form?.querySelector("[data-field-error]")?.scrollIntoView({ block: "center" });
    }
  }, [state]);
  return <span ref={ref} hidden />;
}
