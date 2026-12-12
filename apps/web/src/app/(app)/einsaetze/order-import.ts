"use server";
import { and, eq, sql } from "@kos/db";
import { customers } from "@kos/db/schema";
import { db } from "@/lib/db";
import { mimeOf } from "@/lib/files";
import { loadFormOptions } from "@/lib/options";
import { recognizeOrder } from "@/lib/order-recognition";
import { pdfText } from "@/lib/receipt-recognition";
import { requireOrganization } from "@/lib/session";
import { MAX_FILE_BYTES, MAX_FILE_MB } from "@/lib/upload-limits";
import { euroInput, isTransferService } from "./defaults";

export type OrderImportResult =
  | { values: Record<string, string>; found: string[]; source: "ki" | "text"; note?: string }
  | { error: string };

/** Liest einen eingefügten Auftragstext oder ein Auftrags-PDF und liefert Werte für das Einsatz-Formular. */
export async function readOrderAction(form: FormData): Promise<OrderImportResult> {
  const { organization } = await requireOrganization();
  let text = String(form.get("text") ?? "").slice(0, 50_000);
  const file = form.get("file");
  let pdf: Buffer | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) return { error: `Die Datei ist größer als ${MAX_FILE_MB} MB.` };
    if (mimeOf(file) !== "application/pdf") return { error: "Bitte ein PDF wählen oder den Text der Mail einfügen." };
    pdf = Buffer.from(await file.arrayBuffer());
    const fromPdf = await pdfText(pdf);
    text = [text, fromPdf].filter((t) => t.trim()).join("\n\n");
  }
  if (!text.trim() && !pdf) return { error: "Füg zuerst den Text der Auftragsmail ein." };

  const [options, known] = await Promise.all([
    loadFormOptions(organization.id),
    db.select({ id: customers.id, name: customers.name, email: customers.email }).from(customers)
      .where(and(eq(customers.organizationId, organization.id), sql`${customers.archivedAt} is null`)),
  ]);
  const r = await recognizeOrder(text, pdf, { organizationId: organization.id, customers: known });
  const o = r.order;

  const values: Record<string, string> = { showTransfer: "1" };
  const found: string[] = [];
  const customer = known.find((c) => c.id === o.customerId);
  if (customer) { values.customerId = customer.id; found.push(`Kunde ${customer.name}`); }
  if (o.date) { values.date = o.date; found.push(`am ${o.date.split("-").reverse().join(".")}${o.time ? ` ab ${o.time}` : ""}`); }
  // Die Abholzeit kommt in die Notiz: „Von/Bis“ im Formular sind Arbeitszeiten und brauchen beide Werte
  if (o.fromLocation) { values.fromLocation = o.fromLocation; found.push(`von ${o.fromLocation}`); }
  if (o.toLocation) { values.toLocation = o.toLocation; found.push(`nach ${o.toLocation}`); }
  if (o.licensePlate) { values.licensePlate = o.licensePlate; found.push(o.licensePlate); }

  // Leistung aus dem Katalog (Überführung/Kurier), Preis aus dem Auftrag geht vor
  const service = options.services.find((s) => isTransferService(s.name));
  const base = service?.name ?? "Fahrzeugüberführung";
  values.description = o.vehicle ? `${base} ${o.vehicle}` : base;
  if (o.vehicle) found.push(o.vehicle);
  if (service) Object.assign(values, { serviceId: service.id, unit: service.unit, unitPrice: euroInput(service.priceNetCents) });
  if (o.priceCents != null) {
    Object.assign(values, { unit: "Pauschale", quantity: "1", unitPrice: euroInput(o.priceCents) });
    found.push(`${euroInput(o.priceCents)} €`);
  }
  if (o.kilometers != null) {
    values.kilometers = String(o.kilometers).replace(".", ",");
    found.push(`${values.kilometers} km`);
  }
  const note = [
    o.orderNumber && `Auftrag ${o.orderNumber}`,
    o.time && `Abholung ab ${o.time} Uhr`,
    o.vin && `FIN ${o.vin}`,
  ].filter(Boolean).join(" · ");
  if (note) values.note = note;
  if (o.orderNumber) found.push(`Auftrag ${o.orderNumber}`);
  return { values, found, source: r.source, ...(r.note ? { note: r.note } : {}) };
}
