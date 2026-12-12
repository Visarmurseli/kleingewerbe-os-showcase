import { eurosToCents, parseDecimal } from "@kos/core";
import { z } from "zod";

/** Leere Eingaben werden zu null, sonst getrimmter Text. */
export const optionalText = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null));

export const requiredText = (message: string) => z.string().trim().min(1, message);

/** "85,50" oder "85.50" Euro → Cent; leer → null. */
export const optionalEuroCents = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v || v.trim() === "") return null;
    const n = parseDecimal(v);
    if (n === null || n < 0) {
      ctx.addIssue({ code: "custom", message: "Bitte einen gültigen Betrag eingeben" });
      return z.NEVER;
    }
    return eurosToCents(n);
  });

export type FormState =
  | { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string>; ok?: number; message?: string; id?: string }
  | undefined;

/** React setzt Formulare nach einer Action zurück; die Eingaben kommen deshalb im State zurück. */
export function toFieldErrors(error: z.ZodError, values?: Record<string, string>): FormState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { error: "Bitte die markierten Felder prüfen.", fieldErrors, values };
}

export function formObject(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") out[k] = v;
  return out;
}
