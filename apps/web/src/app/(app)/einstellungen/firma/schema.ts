import { isValidIban, normalizeIban } from "@kos/core";
import { z } from "zod";
import { optionalEuroCents, optionalText, requiredText } from "@/lib/form";

/** Firmendaten in drei Teilen (Konzept v3, E2): je eine Seite der Einstellungen und ein Schritt der Einrichtung. */
export const firmaInput = z.object({
  name: requiredText("Firmenname fehlt"),
  ownerName: optionalText,
  street: optionalText,
  postalCode: optionalText,
  city: optionalText,
  email: optionalText.pipe(z.email("Bitte eine gültige E-Mail-Adresse eingeben").nullable()),
  phone: optionalText,
  website: optionalText,
});

export const bankInput = z.object({
  bankName: optionalText,
  iban: optionalText.transform((v, ctx) => {
    if (!v) return null;
    if (!isValidIban(v)) {
      ctx.addIssue({ code: "custom", message: "Diese IBAN ist ungültig. Bitte noch einmal prüfen." });
      return z.NEVER;
    }
    return normalizeIban(v);
  }),
  bic: optionalText.transform((v) => (v ? v.replace(/\s+/g, "").toUpperCase() : null)),
});

/** Was die Einrichtung im Schritt Steuer fragt; die Seite Steuer fragt dazu Vorauszahlungen und Rücklage. */
export const steuerBasisInput = z.object({
  taxNumber: optionalText,
  vatId: optionalText.transform((v) => (v ? v.replace(/\s+/g, "").toUpperCase() : null)),
  taxMode: z.enum(["kleinunternehmer", "regel"]),
  businessStartedOn: optionalText.pipe(z.iso.date("Bitte ein gültiges Datum eingeben").nullable()),
});

export const steuerInput = steuerBasisInput.extend({
  incomeTaxPrepayments: z.string().optional().transform((v) => v === "on"),
  tradeTaxPrepayments: z.string().optional().transform((v) => v === "on"),
  // Steuer-Rücklage
  otherIncomeCents: optionalEuroCents.transform((v) => v ?? 0),
  churchTaxRate: z.enum(["0", "8", "9"]).optional().transform((v) => Number(v ?? "0")),
  tradeTaxRate: z.string().optional().transform((v, ctx) => {
    const n = v && v.trim() !== "" ? Number(v.replace(/[%\s]/g, "")) : 400;
    if (!Number.isInteger(n) || n < 200 || n > 900) {
      ctx.addIssue({ code: "custom", message: "Hebesatz in Prozent, z. B. 400 (mindestens 200)" });
      return z.NEVER;
    }
    return n;
  }),
});

export const COMPANY_PARTS = { firma: firmaInput, steuer: steuerInput, bank: bankInput } as const;
export type CompanyPart = keyof typeof COMPANY_PARTS;
