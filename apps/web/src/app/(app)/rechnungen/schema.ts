import { eurosToCents, parseDecimal } from "@kos/core";
import { z } from "zod";
import { optionalText } from "@/lib/form";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null))
  .pipe(isoDate.nullable());

export const draftLine = z.object({
  description: z.string().trim().min(1, "Jede Position braucht eine Beschreibung"),
  quantity: z.number().finite().refine((n) => n !== 0, "Menge darf nicht 0 sein"),
  unit: z.string().trim().min(1, "Einheit fehlt").max(20),
  unitPriceNetCents: z.number().int().min(0, "Preise dürfen nicht negativ sein"),
  vatRate: z.union([z.literal(19), z.literal(7), z.literal(0)]),
  jobId: z.uuid().nullable(),
  serviceId: z.uuid().nullable(),
  /** Weiterberechnete Ausgabe, z. B. das Rückfahrt-Ticket zu einem Einsatz. */
  expenseId: z.uuid().nullable().default(null),
});
export type DraftLine = z.infer<typeof draftLine>;

export const draftInput = z.object({
  serviceFrom: optionalDate,
  serviceTo: optionalDate,
  note: optionalText,
  lines: z
    .string()
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Positionen konnten nicht gelesen werden" });
        return z.NEVER;
      }
    })
    .pipe(z.array(draftLine).max(200)),
}).refine((d) => !d.serviceFrom || !d.serviceTo || d.serviceFrom <= d.serviceTo, {
  message: "Das Ende des Leistungszeitraums liegt vor dem Anfang",
  path: ["serviceTo"],
});

export const paymentInput = z.object({
  paidOn: isoDate,
  amount: z
    .string()
    .trim()
    .min(1, "Betrag fehlt")
    .transform((v, ctx) => {
      const n = parseDecimal(v);
      if (n === null || n <= 0) {
        ctx.addIssue({ code: "custom", message: "Bitte einen Betrag größer 0 eingeben" });
        return z.NEVER;
      }
      return eurosToCents(n);
    }),
  note: optionalText,
});
