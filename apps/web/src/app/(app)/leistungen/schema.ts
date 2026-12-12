import { eurosToCents, parseDecimal } from "@kos/core";
import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";

export const UNITS = ["Std", "Pauschale", "km", "Tag", "Stk", "Monat"] as const;

export const serviceInput = z.object({
  name: requiredText("Bezeichnung fehlt"),
  description: optionalText,
  unit: z.enum(UNITS, { message: "Einheit wählen" }),
  price: z
    .string()
    .trim()
    .min(1, "Preis fehlt")
    .transform((v, ctx) => {
      const n = parseDecimal(v);
      if (n === null || n < 0) {
        ctx.addIssue({ code: "custom", message: "Bitte einen gültigen Betrag eingeben" });
        return z.NEVER;
      }
      return eurosToCents(n);
    }),
  vatRate: z.coerce.number().pipe(z.union([z.literal(19), z.literal(7), z.literal(0)])),
});
