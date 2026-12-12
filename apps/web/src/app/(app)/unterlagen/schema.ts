import { RECORD_CATEGORY_KEYS, type RecordCategory } from "@kos/core";
import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum fehlt");

export const recordInput = z.object({
  title: requiredText("Titel fehlt").pipe(z.string().max(200, "Titel ist zu lang")),
  category: z.enum(RECORD_CATEGORY_KEYS as [RecordCategory, ...RecordCategory[]], { message: "Kategorie wählen" }),
  customerId: z.string().optional().transform((v) => (v ? v : null)).pipe(z.uuid().nullable()),
  documentDate: isoDate,
  /** auto = Frist der Kategorie, date = eigenes Datum, forever = dauerhaft, none = keine Frist */
  retention: z.enum(["auto", "date", "forever", "none"]).default("auto"),
  retainUntil: z.string().optional().transform((v) => (v ? v : null)).pipe(isoDate.nullable()),
  note: optionalText.pipe(z.string().max(5000, "Notiz ist zu lang").nullable()),
}).refine((v) => v.retention !== "date" || !!v.retainUntil, { path: ["retainUntil"], message: "Bitte ein Datum angeben" });
