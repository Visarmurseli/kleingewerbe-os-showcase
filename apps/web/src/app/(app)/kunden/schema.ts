import { z } from "zod";
import { optionalEuroCents, optionalText, requiredText } from "@/lib/form";

export const customerInput = z.object({
  type: z.enum(["company", "person"]),
  name: requiredText("Name fehlt"),
  email: optionalText.pipe(z.email("Ungültige E-Mail").nullable()),
  phone: optionalText,
  vatId: optionalText.pipe(
    z.string().regex(/^[A-Z]{2}[0-9A-Z]{2,12}$/, "Format z. B. DE123456789").nullable(),
  ),
  leitwegId: optionalText,
  einvoiceFormat: z.enum(["zugferd", "xrechnung", "pdf"]),
  paymentTermDays: z.coerce.number().int("Ganze Tage").min(0).max(365),
  hourlyRate: optionalEuroCents,
  notes: optionalText,
  // Rechnungsadresse direkt beim Anlegen
  street: optionalText,
  postalCode: optionalText,
  city: optionalText,
});

export const contactInput = z.object({
  name: requiredText("Name fehlt"),
  role: optionalText,
  email: optionalText.pipe(z.email("Ungültige E-Mail").nullable()),
  phone: optionalText,
});

export const addressInput = z.object({
  kind: z.enum(["billing", "site"]),
  label: optionalText,
  street: requiredText("Straße fehlt"),
  postalCode: requiredText("PLZ fehlt"),
  city: requiredText("Ort fehlt"),
});
