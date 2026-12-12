"use client";
import type { ButtonHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass } from "./form";

/**
 * Absende-Knopf für kleine Formulare mit Server-Action (z. B. „Rechnung erstellen“):
 * gesperrt, solange der Server arbeitet. So entsteht bei einem Doppelklick nichts doppelt.
 */
export function SubmitButton({
  children,
  variant = "secondary",
  pendingText = "Einen Moment …",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof buttonClass; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button {...props} disabled={pending || props.disabled} className={props.className ?? buttonClass[variant]}>
      {pending ? pendingText : children}
    </button>
  );
}
