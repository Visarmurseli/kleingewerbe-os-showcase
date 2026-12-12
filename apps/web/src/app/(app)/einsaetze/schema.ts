import { parseDecimal } from "@kos/core";
import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";
import { UNITS } from "../leistungen/schema";

const optUuid = z.string().optional().transform((v) => (v && v !== "" ? v : null)).pipe(z.uuid().nullable());
const optTime = z.string().optional().transform((v) => (v && v !== "" ? v : null)).pipe(z.string().regex(/^\d{2}:\d{2}$/).nullable());
const optNumber = (msg: string) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v || v.trim() === "") return null;
      const n = parseDecimal(v);
      if (n === null || n < 0) {
        ctx.addIssue({ code: "custom", message: msg });
        return z.NEVER;
      }
      return n;
    });

export const jobInput = z
  .object({
    customerId: z.uuid("Kunde wählen"),
    appointmentId: optUuid,
    serviceId: optUuid,
    description: requiredText("Beschreibung fehlt"),
    unit: z.enum(UNITS),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum fehlt"),
    timeFrom: optTime,
    timeTo: optTime,
    breakMinutes: optNumber("Ungültige Pause"),
    kilometers: optNumber("Ungültige Kilometer"),
    quantity: optNumber("Ungültige Menge"),
    unitPrice: optNumber("Ungültiger Preis"),
    fromLocation: optionalText,
    toLocation: optionalText,
    licensePlate: optionalText,
    odometerStart: optNumber("Ungültiger Kilometerstand"),
    odometerEnd: optNumber("Ungültiger Kilometerstand"),
    note: optionalText,
  })
  .refine((v) => !(v.odometerStart != null && v.odometerEnd != null && v.odometerEnd < v.odometerStart), {
    message: "Endstand ist kleiner als der Startstand",
    path: ["odometerEnd"],
  })
  .refine((v) => (v.timeFrom == null) === (v.timeTo == null), { message: "Beginn und Ende angeben", path: ["timeTo"] })
  .refine((v) => v.unitPrice != null, { message: "Preis fehlt", path: ["unitPrice"] });
