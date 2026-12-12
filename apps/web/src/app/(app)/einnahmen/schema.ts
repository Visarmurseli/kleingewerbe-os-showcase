import { eurosToCents, parseDecimal } from "@kos/core";
import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum fehlt");

export const incomeInput = z.object({
  kind: z.enum(["self_billing", "no_invoice", "other"], { message: "Bitte die Art wählen" }),
  payer: requiredText("Von wem kam das Geld?").pipe(z.string().max(200, "Höchstens 200 Zeichen")),
  date: isoDate,
  reference: optionalText.pipe(z.string().max(100, "Höchstens 100 Zeichen").nullable()),
  description: optionalText.pipe(z.string().max(500, "Höchstens 500 Zeichen").nullable()),
  gross: z.string().trim().min(1, "Betrag fehlt").transform((v, ctx) => {
    const n = parseDecimal(v);
    if (n === null || n <= 0) {
      ctx.addIssue({ code: "custom", message: "Bitte einen Betrag größer 0 eingeben" });
      return z.NEVER;
    }
    if (n > 10_000_000) {
      ctx.addIssue({ code: "custom", message: "Der Betrag ist zu hoch" });
      return z.NEVER;
    }
    return eurosToCents(n);
  }),
  vatRate: z.coerce.number().pipe(z.union([z.literal(19), z.literal(7), z.literal(0)])).default(0),
  receivedOn: z.string().optional().transform((v) => (v && v.trim() !== "" ? v.trim() : null)).pipe(isoDate.nullable()),
});
