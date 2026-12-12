import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";

const uuidOrNull = z
  .string()
  .optional()
  .transform((v) => (v && v !== "" ? v : null))
  .pipe(z.uuid().nullable());

export const appointmentInput = z
  .object({
    customerId: uuidOrNull,
    title: requiredText("Titel fehlt"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum fehlt"),
    from: z.string().regex(/^\d{2}:\d{2}$/, "Beginn fehlt"),
    to: z.string().regex(/^\d{2}:\d{2}$/, "Ende fehlt"),
    addressId: uuidOrNull,
    location: optionalText,
    toLocation: optionalText,
    serviceId: uuidOrNull,
    notes: optionalText,
  })
  .refine((v) => v.to > v.from, { message: "Ende muss nach dem Beginn liegen", path: ["to"] });
