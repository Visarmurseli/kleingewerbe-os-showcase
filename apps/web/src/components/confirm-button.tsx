"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";

const secondary = "btn-secondary";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="btn-danger">
      {pending ? "Einen Moment …" : label}
    </button>
  );
}

/**
 * Knopf für Aktionen, die sich nicht rückgängig machen lassen (Löschen, Stornieren).
 * Erst der zweite Klick auf die rote Bestätigung führt die Server-Action aus.
 */
export function ConfirmButton({
  action,
  label,
  question,
  confirmLabel,
  variant = "button",
}: {
  action: (form: FormData) => void | Promise<void>;
  label: string;
  question: string;
  confirmLabel: string;
  variant?: "button" | "link";
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={variant === "link" ? "text-xs text-muted underline hover:text-neutral-900" : secondary}>
        {label}
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-2" aria-label={question}>
      <span className="text-sm">{question}</span>
      <Submit label={confirmLabel} />
      <button type="button" onClick={() => setAsking(false)} className={secondary}>Abbrechen</button>
    </form>
  );
}
