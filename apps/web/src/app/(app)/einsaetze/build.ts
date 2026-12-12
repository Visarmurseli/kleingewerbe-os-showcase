import { and, eq } from "@kos/db";
import { jobQuantity, minutesBetween } from "@kos/core";
import { appointments, customers, services } from "@kos/db/schema";
import { db } from "@/lib/db";
import { toFieldErrors } from "@/lib/form";
import { jobInput } from "./schema";

/**
 * Prüft die Formularwerte eines Einsatzes und rechnet Minuten, Kilometer und Menge aus.
 * Liefert die Werte für die Datenbank oder den Formularzustand mit Fehlern.
 */
export async function buildJob(organizationId: string, raw: Record<string, string>) {
  const parsed = jobInput.safeParse(raw);
  if (!parsed.success) return { error: toFieldErrors(parsed.error, raw) } as const;
  const d = parsed.data;
  const own = async (table: typeof customers | typeof services | typeof appointments, id: string | null) => {
    if (!id) return true;
    const [row] = await db.select({ id: table.id }).from(table).where(and(eq(table.id, id), eq(table.organizationId, organizationId)));
    return Boolean(row);
  };
  if (!(await own(customers, d.customerId)) || !(await own(services, d.serviceId)) || !(await own(appointments, d.appointmentId))) {
    return { error: { error: "Verknüpfter Datensatz nicht gefunden", values: raw } } as const;
  }

  const minutes = d.timeFrom && d.timeTo ? minutesBetween(d.timeFrom, d.timeTo) : null;
  const kilometers = d.kilometers ?? (d.odometerStart != null && d.odometerEnd != null ? d.odometerEnd - d.odometerStart : null);
  // Stunden ohne Uhrzeiten: die eingegebene Menge gilt direkt als Stunden
  const quantity =
    d.unit === "Std" && minutes == null
      ? (d.quantity ?? 0)
      : jobQuantity({ unit: d.unit, minutes, breakMinutes: d.breakMinutes, kilometers, quantity: d.quantity });
  if (quantity <= 0) return { error: { error: "Menge ist 0. Bitte Zeiten, Kilometer oder Menge angeben.", values: raw } } as const;

  return {
    values: {
      customerId: d.customerId,
      appointmentId: d.appointmentId,
      serviceId: d.serviceId,
      description: d.description,
      unit: d.unit,
      date: d.date,
      timeFrom: d.timeFrom,
      timeTo: d.timeTo,
      minutes,
      breakMinutes: Math.round(d.breakMinutes ?? 0),
      kilometers: kilometers != null ? String(kilometers) : null,
      quantity,
      unitPriceNetCents: Math.round((d.unitPrice ?? 0) * 100),
      fromLocation: d.fromLocation,
      toLocation: d.toLocation,
      licensePlate: d.licensePlate?.toUpperCase() ?? null,
      odometerStart: d.odometerStart != null ? Math.round(d.odometerStart) : null,
      odometerEnd: d.odometerEnd != null ? Math.round(d.odometerEnd) : null,
      note: d.note,
    },
  } as const;
}
