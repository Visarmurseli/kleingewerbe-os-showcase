import { parseDamageMarks, parseDecimal } from "@kos/core";
import { z } from "zod";
import { optionalText } from "@/lib/form";
import { FUEL_LEVELS, HANDOVER_CONDITIONS, HANDOVER_ITEMS, isSignature } from "@/lib/handover-labels";

const optInt = (message: string, max: number) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v || v.trim() === "") return null;
      const n = parseDecimal(v);
      if (n === null || n < 0 || n > max || !Number.isInteger(n)) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return n;
    });

const optSignature = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    if (!isSignature(v)) {
      ctx.addIssue({ code: "custom", message: "Unterschrift unlesbar. Bitte noch einmal unterschreiben." });
      return z.NEVER;
    }
    return v;
  });

export const handoverInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum fehlt"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Uhrzeit fehlt"),
  place: optionalText,
  vehicle: optionalText,
  licensePlate: optionalText.transform((v) => v?.toUpperCase() ?? null),
  vin: optionalText
    .transform((v) => v?.replace(/\s+/g, "").toUpperCase() ?? null)
    .pipe(z.string().regex(/^[A-Z0-9]{5,20}$/, "FIN: nur Buchstaben und Ziffern, meist 17 Zeichen").nullable()),
  odometerKm: optInt("Bitte den km-Stand als ganze Zahl eingeben, z. B. 48.250", 9_999_999),
  fuel: z.enum(FUEL_LEVELS).optional().or(z.literal("")).transform((v) => v || null),
  charge: optInt("Akku in Prozent: 0 bis 100", 100),
  keys: optInt("Anzahl der Schlüssel: 0 bis 20", 20),
  damage: z.enum(["none", "some"]).optional().or(z.literal("")).transform((v) => v || null),
  damages: optionalText,
  damageMarks: z.string().optional().transform((v, ctx) => {
    const marks = parseDamageMarks(v ?? "");
    if (!marks) {
      ctx.addIssue({ code: "custom", message: "Die Skizze ließ sich nicht lesen. Bitte die Punkte neu setzen." });
      return z.NEVER;
    }
    return marks;
  }),
  itemsOther: optionalText.pipe(z.string().max(200, "Höchstens 200 Zeichen").nullable()),
  notes: optionalText,
  counterpartName: optionalText,
  counterpartSignature: optSignature,
  driverName: optionalText,
  driverSignature: optSignature,
  signedOnPaper: z.string().optional().transform((v) => v === "1"),
  sendMail: z.string().optional().transform((v) => v === "1"),
  mailTo: z.string().optional().transform((v) => {
    const t = v?.trim() ?? "";
    return z.email().safeParse(t).success ? t : null;
  }),
});

export const handoverMailInput = z.object({
  to: z.email("Bitte eine gültige E-Mail-Adresse eingeben"),
  subject: z.string().trim().min(1, "Betreff fehlt").max(200, "Betreff ist zu lang").refine((v) => !/[\r\n]/.test(v), "Betreff darf keinen Zeilenumbruch enthalten"),
  body: z.string().trim().min(1, "Text fehlt").max(10_000, "Text ist zu lang"),
});

/** Ausgewählte Häkchen: nur Einträge aus den festen Listen, dazu „Sonstiges“ als eigener Eintrag. */
export function pickedItems(form: FormData, other: string | null): string[] {
  const picked = form.getAll("items").filter((v): v is string => typeof v === "string" && (HANDOVER_ITEMS as readonly string[]).includes(v));
  return [...new Set(picked), ...(other ? [other] : [])];
}

export function pickedConditions(form: FormData): string[] {
  return [...new Set(form.getAll("conditions").filter((v): v is string => typeof v === "string" && (HANDOVER_CONDITIONS as readonly string[]).includes(v)))];
}
