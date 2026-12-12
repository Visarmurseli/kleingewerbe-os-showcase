import { EXPENSE_CATEGORIES, type ExpenseCategory, eurosToCents, parseDecimal } from "@kos/core";
import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum fehlt");

export const expenseInput = z.object({
  date: isoDate,
  supplier: requiredText("Lieferant oder Händler fehlt"),
  supplierReference: optionalText,
  description: optionalText,
  gross: z.string().trim().min(1, "Betrag fehlt").transform((v, ctx) => {
    const n = parseDecimal(v);
    if (n === null || n <= 0) {
      ctx.addIssue({ code: "custom", message: "Bitte einen Betrag größer 0 eingeben" });
      return z.NEVER;
    }
    return eurosToCents(n);
  }),
  vatRate: z.coerce.number().pipe(z.union([z.literal(19), z.literal(7), z.literal(0)])).default(19),
  euerCategory: z.enum(Object.keys(EXPENSE_CATEGORIES) as [ExpenseCategory, ...ExpenseCategory[]], { message: "Kategorie wählen" }),
  paidOn: z.string().optional().transform((v) => (v && v.trim() !== "" ? v.trim() : null)).pipe(isoDate.nullable()),
});
