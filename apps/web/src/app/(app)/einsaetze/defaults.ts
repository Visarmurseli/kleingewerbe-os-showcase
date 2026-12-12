import type { jobs } from "@kos/db/schema";

type Job = typeof jobs.$inferSelect;

/** Leistungen mit Abhol- und Zielort (Überführung, Transfer, Kurier, Transport): Fahrt-Felder gleich zeigen. */
export const isTransferService = (name?: string | null) => Boolean(name && /berf(ü|ue|u)hr|transfer|kurier|transport/i.test(name));

const de = (n: number | string | null | undefined) => (n == null || n === "" ? "" : String(n).replace(".", ","));
export const euroInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/** Formularwerte eines gespeicherten Einsatzes. */
export function jobToValues(j: Job): Record<string, string> {
  return {
    appointmentId: j.appointmentId ?? "",
    customerId: j.customerId,
    serviceId: j.serviceId ?? "",
    description: j.description,
    unit: j.unit,
    date: j.date,
    timeFrom: j.timeFrom ?? "",
    timeTo: j.timeTo ?? "",
    breakMinutes: j.breakMinutes ? String(j.breakMinutes) : "",
    kilometers: de(j.kilometers),
    quantity: de(j.quantity),
    unitPrice: euroInput(j.unitPriceNetCents),
    fromLocation: j.fromLocation ?? "",
    toLocation: j.toLocation ?? "",
    licensePlate: j.licensePlate ?? "",
    odometerStart: j.odometerStart != null ? String(j.odometerStart) : "",
    odometerEnd: j.odometerEnd != null ? String(j.odometerEnd) : "",
    note: j.note ?? "",
  };
}

/**
 * Vorlage für einen weiteren Einsatz nach dem Muster eines vorhandenen.
 * Übernommen wird, was den Auftrag ausmacht: Kunde, Leistung, Text, Preis, Menge und Strecke.
 * Was nur für dieses eine Mal gilt, bleibt leer: Kennzeichen, km-Stände, Notiz, Termin.
 *
 * sameDay: direkt nach dem Speichern („nächsten erfassen“). Dann bleibt das Datum,
 * aber die Uhrzeiten sind neu. Sonst (Kopieren) gilt heute, mit denselben Zeiten.
 */
export function nextJobValues(j: Job, { sameDay, today }: { sameDay: boolean; today: string }): Record<string, string> {
  const v: Record<string, string> = {
    ...jobToValues(j),
    appointmentId: "",
    licensePlate: "",
    odometerStart: "",
    odometerEnd: "",
    note: "",
    date: sameDay ? j.date : today,
  };
  if (j.fromLocation || j.toLocation || j.licensePlate || j.odometerStart != null) v.showTransfer = "1";
  // Aus km-Ständen gerechnete Kilometer gelten nur für dieses Fahrzeug; direkt eingegebene (feste Strecke) bleiben.
  if (j.odometerStart != null || j.odometerEnd != null) v.kilometers = "";
  if (sameDay && j.unit === "Std") Object.assign(v, { timeFrom: "", timeTo: "", breakMinutes: "", quantity: "" });
  return v;
}
