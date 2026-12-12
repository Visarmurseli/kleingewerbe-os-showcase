import { isRecurringInterval } from "@kos/core";
import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";

export const recurringInput = z.object({
  title: requiredText("Bitte eine Bezeichnung eingeben, z. B. „Kundenservice monatlich“").pipe(z.string().max(120, "Höchstens 120 Zeichen")),
  intervalMonths: z.string().transform((v, ctx) => {
    const n = Number(v);
    if (!isRecurringInterval(n)) {
      ctx.addIssue({ code: "custom", message: "Bitte ein Intervall wählen" });
      return z.NEVER;
    }
    return n;
  }),
  nextDate: z.iso.date("Bitte ein gültiges Datum eingeben"),
  endDate: optionalText.pipe(z.iso.date("Bitte ein gültiges Datum eingeben").nullable()),
  inAdvance: z.enum(["voraus", "nachhinein"]).transform((v) => v === "voraus"),
}).refine((d) => !d.endDate || d.endDate >= d.nextDate, { message: "Das Ende liegt vor dem ersten Stichtag", path: ["endDate"] });
