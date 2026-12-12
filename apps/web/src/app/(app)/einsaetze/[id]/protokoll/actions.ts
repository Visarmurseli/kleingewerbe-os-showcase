"use server";
import { localToUtc } from "@kos/core";
import { and, eq, sql } from "@kos/db";
import { files, handovers, jobs } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { checkPhoto, mimeOf, storeFile } from "@/lib/files";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { type HandoverKind, KIND_SLUG, MAX_PHOTOS, pickupDamages } from "@/lib/handover-labels";
import type { Handover } from "@/lib/handovers";
import { deliverHandoverMail, handoverMailText as handoverMailTextFor } from "@/lib/handover-mail";
import { isUuid } from "@/lib/ids";
import { type OdometerReading, recognizeOdometer } from "@/lib/odometer-recognition";
import { requireOrganization } from "@/lib/session";
import { buildJob } from "../../build";
import { jobToValues } from "../../defaults";
import { handoverInput, handoverMailInput, pickedConditions, pickedItems } from "./schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const pagePath = (jobId: string, kind: HandoverKind) => `/einsaetze/${jobId}/protokoll/${KIND_SLUG[kind]}`;

/**
 * Legt das Protokoll an und öffnet es. Vorbelegt aus dem Einsatz (Ort, Kennzeichen) und bei der Übergabe aus der
 * Abholung: Fahrzeug, FIN, Schlüssel, was dabei ist und die schon bekannten Schäden.
 */
export async function startHandover(jobId: string, kind: HandoverKind) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(jobId) || (kind !== "pickup" && kind !== "delivery")) redirect("/einsaetze");
  const [job] = await db.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.organizationId, organization.id)));
  if (!job) redirect("/einsaetze");
  await db.transaction(async (tx) => {
    const [pickup] = kind === "delivery"
      ? await tx.select().from(handovers).where(and(eq(handovers.jobId, jobId), eq(handovers.kind, "pickup")))
      : [];
    const [h] = await tx.insert(handovers).values({
      organizationId: organization.id,
      jobId,
      kind,
      at: new Date(),
      place: (kind === "pickup" ? job.fromLocation : job.toLocation) ?? null,
      licensePlate: job.licensePlate ?? pickup?.licensePlate ?? null,
      vehicle: pickup?.vehicle ?? null,
      vin: pickup?.vin ?? null,
      keys: pickup?.keys ?? null,
      items: pickup?.items ?? [],
      // Bekannte Schäden gehen mit; ob etwas dazugekommen ist, muss bei der Übergabe neu angegeben werden
      damages: pickup?.damages ? pickupDamages(pickup.damages) : null,
      damageMarks: (pickup?.damageMarks ?? []).map((m) => ({ ...m, before: true })),
      driverName: pickup?.driverName ?? organization.ownerName ?? user.name,
    }).onConflictDoNothing({ target: [handovers.jobId, handovers.kind] }).returning();
    if (h) await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "handover", entityId: h.id, after: h });
  });
  revalidatePath(`/einsaetze/${jobId}`);
  redirect(pagePath(jobId, kind));
}

/**
 * Übernimmt den km-Stand ins Einsatzformular (Abholung → km-Stand Start, Übergabe → km-Stand Ende), solange der Einsatz
 * offen ist und dort nichts anderes von Hand steht. Kilometer und Menge rechnet der Einsatz dann selbst neu.
 */
async function syncOdometer(tx: Tx, organizationId: string, userId: string, h: Handover, previousKm: number | null) {
  if (h.odometerKm == null) return;
  const [job] = await tx.select().from(jobs).where(and(eq(jobs.id, h.jobId), eq(jobs.organizationId, organizationId))).for("update");
  if (!job || job.status === "invoiced") return;
  const field = h.kind === "pickup" ? "odometerStart" : "odometerEnd";
  const current = job[field];
  if (current === h.odometerKm || (current != null && current !== previousKm)) return;
  const raw = { ...jobToValues(job), [field]: String(h.odometerKm) };
  // Aus den km-Ständen gerechnete Kilometer neu rechnen lassen; von Hand eingetragene (feste Strecke) bleiben
  const derived = job.odometerStart != null && job.odometerEnd != null && job.kilometers != null
    && Number(job.kilometers) === job.odometerEnd - job.odometerStart;
  if (derived) raw.kilometers = "";
  const built = await buildJob(organizationId, raw);
  if ("error" in built) return;
  const [after] = await tx.update(jobs).set({ ...built.values, updatedAt: new Date() }).where(eq(jobs.id, job.id)).returning();
  await audit(tx, { organizationId, userId, action: "update", entity: "job", entityId: job.id, before: job, after });
}

/** Speichert das Protokoll. Mit intent=complete wird es abgeschlossen und danach nicht mehr geändert. */
export async function saveHandover(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = handoverInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const d = parsed.data;
  const complete = form.get("intent") === "complete";
  let at: Date;
  try {
    at = localToUtc(d.date, d.time);
  } catch {
    return { error: "Bitte die markierten Felder prüfen.", fieldErrors: { date: "Ungültiges Datum" }, values: raw };
  }
  const fuel = d.charge != null ? `Akku ${d.charge} %` : d.fuel;
  const noDamage = d.damage === "none";
  // Nach dem Abschluss das PDF an den Kunden schicken (Häkchen im Formular)
  const mailTo = complete && d.sendMail ? d.mailTo : null;

  const result = await db.transaction(async (tx): Promise<{ error: string; fieldErrors?: Record<string, string> } | { done: Handover }> => {
    const [before] = await tx.select().from(handovers)
      .where(and(eq(handovers.id, id), eq(handovers.organizationId, organization.id))).for("update");
    if (!before) return { error: "Protokoll nicht gefunden." };
    if (before.completedAt) return { error: "Das Protokoll ist abgeschlossen und kann nicht mehr geändert werden." };

    const fieldErrors: Record<string, string> = {};
    if (d.odometerKm != null) {
      const [other] = await tx.select({ km: handovers.odometerKm }).from(handovers)
        .where(and(eq(handovers.jobId, before.jobId), eq(handovers.kind, before.kind === "pickup" ? "delivery" : "pickup")));
      if (other?.km != null && (before.kind === "delivery" ? d.odometerKm < other.km : d.odometerKm > other.km)) {
        fieldErrors.odometerKm = before.kind === "delivery"
          ? `Kleiner als bei der Abholung (${other.km.toLocaleString("de-DE")} km). Bitte prüfen.`
          : `Größer als bei der Übergabe (${other.km.toLocaleString("de-DE")} km). Bitte prüfen.`;
      }
    }
    if (complete) {
      if (d.sendMail && !d.mailTo) fieldErrors.mailTo = "Bitte eine gültige E-Mail-Adresse eingeben oder das Häkchen herausnehmen.";
      if (d.odometerKm == null) fieldErrors.odometerKm ??= "Für den Abschluss fehlt der km-Stand.";
      if (!fuel) fieldErrors.fuel = "Für den Abschluss fehlt der Tank- oder Akkustand.";
      if (!d.damage) fieldErrors.damage = "Bitte angeben, ob Schäden zu sehen sind.";
      else if (d.damage === "some" && !d.damages && d.damageMarks.length === 0) fieldErrors.damages = "Bitte die Schäden in der Skizze markieren oder beschreiben.";
      if (!d.signedOnPaper) {
        if (!d.counterpartName) fieldErrors.counterpartName = "Name fehlt.";
        if (!d.counterpartSignature) fieldErrors.counterpartSignature = "Unterschrift fehlt.";
        if (!d.driverSignature) fieldErrors.driverSignature = "Deine Unterschrift fehlt.";
      } else {
        const [photo] = await tx.select({ id: files.id }).from(files).where(eq(files.handoverId, id)).limit(1);
        if (!photo) fieldErrors.signedOnPaper = "Bitte das unterschriebene Papierprotokoll fotografieren und oben bei den Fotos hinzufügen.";
      }
    }
    if (Object.keys(fieldErrors).length) return { error: "Bitte die markierten Felder prüfen.", fieldErrors };

    const [after] = await tx.update(handovers).set({
      at, place: d.place, vehicle: d.vehicle, licensePlate: d.licensePlate, vin: d.vin, odometerKm: d.odometerKm, fuel, keys: d.keys,
      items: pickedItems(form, d.itemsOther), conditions: pickedConditions(form),
      noDamage, damages: noDamage ? null : d.damages, damageMarks: noDamage ? [] : d.damageMarks, notes: d.notes,
      counterpartName: d.counterpartName, counterpartSignature: d.counterpartSignature,
      driverName: d.driverName, driverSignature: d.driverSignature, signedOnPaper: d.signedOnPaper,
      completedAt: complete ? new Date() : null, updatedAt: new Date(),
    }).where(eq(handovers.id, id)).returning();
    await syncOdometer(tx, organization.id, user.id, after!, before.odometerKm);
    await audit(tx, {
      organizationId: organization.id, userId: user.id, action: complete ? "complete" : "update", entity: "handover", entityId: id,
      // Unterschriften nicht ins Protokoll kopieren (groß und ohne Aussage), nur ob es sie gibt
      before: { ...before, counterpartSignature: Boolean(before.counterpartSignature), driverSignature: Boolean(before.driverSignature) },
      after: { ...after, counterpartSignature: Boolean(after!.counterpartSignature), driverSignature: Boolean(after!.driverSignature) },
    });
    return { done: after! };
  });
  if (!("done" in result)) return { ...result, values: raw };
  revalidatePath(`/einsaetze/${result.done.jobId}`);
  revalidatePath("/einsaetze");
  revalidatePath(pagePath(result.done.jobId, result.done.kind));
  if (complete) {
    let mail = "";
    if (mailTo) {
      const r = await deliverHandoverMail(organization, user.id, result.done, { to: mailTo, ...handoverMailTextFor(organization, result.done) });
      mail = "ok" in r ? "&mail=ok" : `&mail=fehler&grund=${encodeURIComponent(r.error.slice(0, 200))}`;
    }
    redirect(`${pagePath(result.done.jobId, result.done.kind)}?abgeschlossen=1${mail}`);
  }
  return { ok: Date.now(), values: raw };
}

/**
 * Fotos zum Protokoll, eines oder mehrere je Aufruf. Die Reihenfolge der Aufnahme bleibt erhalten (Foto 1, 2, …),
 * auf sie verweisen die Schadensangaben.
 */
export async function addHandoverPhotos(id: string, form: FormData): Promise<{ error?: string; added?: number }> {
  const { user, organization } = await requireOrganization();
  const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const result = await storePhotos(organization.id, user.id, id, photos);
  if ("error" in result) return { error: result.error };
  return { added: result.added };
}

async function storePhotos(organizationId: string, userId: string, id: string, photos: File[]): Promise<{ error: string } | { added: number; total: number; h: Handover }> {
  if (!isUuid(id)) return { error: "Protokoll nicht gefunden." };
  if (photos.length === 0) return { error: "Kein Foto ausgewählt." };
  for (const f of photos) {
    const problem = checkPhoto(f);
    if (problem) return { error: problem };
  }
  const result = await db.transaction(async (tx): Promise<{ error: string } | { added: number; total: number; h: Handover }> => {
    const [h] = await tx.select().from(handovers)
      .where(and(eq(handovers.id, id), eq(handovers.organizationId, organizationId))).for("update");
    if (!h) return { error: "Protokoll nicht gefunden." };
    if (h.completedAt) return { error: "Das Protokoll ist abgeschlossen. Fotos lassen sich nicht mehr ändern." };
    const [{ n }] = (await tx.select({ n: sql<number>`count(*)::int` }).from(files).where(eq(files.handoverId, id))) as [{ n: number }];
    if (n + photos.length > MAX_PHOTOS) return { error: `Höchstens ${MAX_PHOTOS} Fotos je Protokoll.` };
    const base = Date.now();
    for (const [i, f] of photos.entries()) await storeFile(tx, organizationId, f, { handoverId: id }, { createdAt: new Date(base + i) });
    await audit(tx, { organizationId, userId, action: "add_photos", entity: "handover", entityId: id, after: { count: photos.length } });
    return { added: photos.length, total: n + photos.length, h };
  });
  if ("error" in result) return result;
  revalidatePath(pagePath(result.h.jobId, result.h.kind));
  revalidatePath(`/einsaetze/${result.h.jobId}`);
  return result;
}

/**
 * Tachofoto: wird wie jedes Protokollfoto gespeichert und dann gelesen (mit KI, wenn sie eingeschaltet ist, sonst lokal).
 * Der km-Stand des anderen Protokolls grenzt ein, welche Zahl auf dem Foto in Frage kommt.
 */
export async function readOdometerPhoto(id: string, form: FormData): Promise<{ error: string } | (OdometerReading & { photo: number })> {
  const { user, organization } = await requireOrganization();
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return { error: "Kein Foto ausgewählt." };
  const stored = await storePhotos(organization.id, user.id, id, [photo]);
  if ("error" in stored) return { error: stored.error };
  const [other] = await db.select({ km: handovers.odometerKm }).from(handovers)
    .where(and(eq(handovers.jobId, stored.h.jobId), eq(handovers.kind, stored.h.kind === "pickup" ? "delivery" : "pickup")));
  const otherKm = other?.km ?? null;
  const reading = await recognizeOdometer(Buffer.from(await photo.arrayBuffer()), mimeOf(photo), {
    organizationId: organization.id,
    min: stored.h.kind === "delivery" ? otherKm : null,
    max: stored.h.kind === "pickup" ? otherKm : null,
  });
  return { ...reading, photo: stored.total };
}

export async function removeHandoverPhoto(id: string, fileId: string): Promise<{ error?: string }> {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id) || !isUuid(fileId)) return { error: "Foto nicht gefunden." };
  const result = await db.transaction(async (tx) => {
    const [h] = await tx.select().from(handovers)
      .where(and(eq(handovers.id, id), eq(handovers.organizationId, organization.id))).for("update");
    if (!h) return { error: "Protokoll nicht gefunden." };
    if (h.completedAt) return { error: "Das Protokoll ist abgeschlossen. Fotos lassen sich nicht mehr ändern." };
    const gone = await tx.delete(files).where(and(eq(files.id, fileId), eq(files.handoverId, id), eq(files.organizationId, organization.id)))
      .returning({ name: files.name, sha256: files.sha256 });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "remove_photo", entity: "handover", entityId: id, before: gone[0] ?? null });
    return { h };
  });
  if ("error" in result) return { error: result.error };
  revalidatePath(pagePath(result.h.jobId, result.h.kind));
  revalidatePath(`/einsaetze/${result.h.jobId}`);
  return {};
}

/** Löscht ein Protokoll samt Fotos. Der km-Stand im Einsatz bleibt stehen. */
export async function deleteHandover(id: string) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id)) redirect("/einsaetze");
  const jobId = await db.transaction(async (tx) => {
    const [h] = await tx.delete(handovers).where(and(eq(handovers.id, id), eq(handovers.organizationId, organization.id))).returning();
    if (!h) return null;
    await audit(tx, {
      organizationId: organization.id, userId: user.id, action: "delete", entity: "handover", entityId: id,
      before: { ...h, counterpartSignature: Boolean(h.counterpartSignature), driverSignature: Boolean(h.driverSignature) },
    });
    return h.jobId;
  });
  if (!jobId) redirect("/einsaetze");
  revalidatePath(`/einsaetze/${jobId}`);
  redirect(`/einsaetze/${jobId}?protokoll=geloescht`);
}

/** Protokoll (abgeschlossen) per E-Mail schicken, von der Ansicht des Protokolls aus. */
export async function sendHandoverMail(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = handoverMailInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  if (!isUuid(id)) return { error: "Protokoll nicht gefunden.", values: raw };
  const [h] = await db.select().from(handovers).where(and(eq(handovers.id, id), eq(handovers.organizationId, organization.id)));
  if (!h) return { error: "Protokoll nicht gefunden.", values: raw };
  const r = await deliverHandoverMail(organization, user.id, h, parsed.data);
  if ("error" in r) return { error: r.error, values: raw };
  revalidatePath(pagePath(h.jobId, h.kind));
  return { ok: Date.now() };
}
