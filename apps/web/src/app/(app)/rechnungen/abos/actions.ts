"use server";
import { nextRunAfter, todayLocal } from "@kos/core";
import { and, asc, eq } from "@kos/db";
import { documentLines, documents, recurringInvoices } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { isUuid } from "@/lib/ids";
import { linesForRecurring } from "@/lib/recurring";
import { requireOrganization } from "@/lib/session";
import { recurringInput } from "./schema";

function refresh(id?: string) {
  revalidatePath("/rechnungen");
  revalidatePath("/rechnungen/abos");
  if (id) revalidatePath(`/rechnungen/abos/${id}`);
}

/** Legt aus einer Rechnung (oder einem Entwurf) ein Abo mit denselben Positionen an. */
export async function createRecurringFromDocument(documentId: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = recurringInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const d = parsed.data;
  if (d.nextDate < todayLocal()) return { error: "Der erste Stichtag darf nicht in der Vergangenheit liegen.", fieldErrors: { nextDate: "Heute oder später" }, values: raw };
  if (!isUuid(documentId)) return { error: "Rechnung nicht gefunden." };
  const [doc] = await db.select().from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.organizationId, organization.id), eq(documents.kind, "invoice")));
  if (!doc) return { error: "Rechnung nicht gefunden." };
  if (doc.recurringId) return { error: "Diese Rechnung gehört schon zu einem Abo.", values: raw };
  const lines = await db.select().from(documentLines).where(eq(documentLines.documentId, doc.id)).orderBy(asc(documentLines.position));
  if (lines.length === 0) return { error: "Die Rechnung hat noch keine Positionen. Bitte erst Positionen eintragen und speichern.", values: raw };
  const id = await db.transaction(async (tx) => {
    const [r] = await tx.insert(recurringInvoices).values({
      organizationId: organization.id,
      customerId: doc.customerId,
      title: d.title,
      intervalMonths: d.intervalMonths,
      startDate: d.nextDate,
      nextDate: d.nextDate,
      endDate: d.endDate,
      inAdvance: d.inAdvance,
      lines: linesForRecurring(lines),
      note: doc.note,
    }).returning();
    // Die Vorlage gehört dazu: erscheint in der Liste des Abos und bietet kein zweites Abo an
    await tx.update(documents).set({ recurringId: r!.id }).where(eq(documents.id, doc.id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "recurring_invoice", entityId: r!.id, after: { ...r, sourceDocumentId: doc.id } });
    return r!.id;
  });
  refresh();
  revalidatePath(`/rechnungen/${doc.id}`);
  redirect(`/rechnungen/abos/${id}?neu=1`);
}

/** Ändert Bezeichnung, Intervall, nächsten Stichtag, Ende und Leistungszeitraum. */
export async function updateRecurring(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = recurringInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const d = parsed.data;
  if (!isUuid(id)) return { error: "Abo nicht gefunden." };
  const [before] = await db.select().from(recurringInvoices).where(and(eq(recurringInvoices.id, id), eq(recurringInvoices.organizationId, organization.id)));
  if (!before) return { error: "Abo nicht gefunden." };
  const moved = d.nextDate !== before.nextDate || d.intervalMonths !== before.intervalMonths;
  if (moved && d.nextDate < todayLocal()) return { error: "Der nächste Stichtag darf nicht in der Vergangenheit liegen.", fieldErrors: { nextDate: "Heute oder später" }, values: raw };
  const [after] = await db.update(recurringInvoices).set({
    title: d.title,
    intervalMonths: d.intervalMonths,
    // Neuer Rhythmus: ab dem neuen Stichtag weiterzählen
    ...(moved ? { startDate: d.nextDate, nextDate: d.nextDate } : {}),
    endDate: d.endDate,
    inAdvance: d.inAdvance,
    updatedAt: new Date(),
  }).where(eq(recurringInvoices.id, id)).returning();
  await audit(db, { organizationId: organization.id, userId: user.id, action: "update", entity: "recurring_invoice", entityId: id, before, after });
  refresh(id);
  return { ok: Date.now(), values: raw };
}

/** Pausieren oder fortsetzen. Beim Fortsetzen werden pausierte Zeiträume nicht nachberechnet. */
export async function toggleRecurring(id: string) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id)) return;
  const [r] = await db.select().from(recurringInvoices).where(and(eq(recurringInvoices.id, id), eq(recurringInvoices.organizationId, organization.id)));
  if (!r) return;
  const today = todayLocal();
  let next = r.nextDate;
  if (!r.active) while (next < today) next = nextRunAfter(r.startDate, r.intervalMonths, next);
  const ended = !r.active && r.endDate != null && next > r.endDate;
  if (ended) return;
  await db.update(recurringInvoices).set({ active: !r.active, nextDate: next, updatedAt: new Date() }).where(eq(recurringInvoices.id, id));
  await audit(db, { organizationId: organization.id, userId: user.id, action: r.active ? "pause" : "resume", entity: "recurring_invoice", entityId: id });
  refresh(id);
}

/** Löscht das Abo. Schon angelegte Rechnungen bleiben, nur die Verbindung zum Abo entfällt. */
export async function deleteRecurring(id: string) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id)) redirect("/rechnungen/abos");
  await db.transaction(async (tx) => {
    const [r] = await tx.delete(recurringInvoices).where(and(eq(recurringInvoices.id, id), eq(recurringInvoices.organizationId, organization.id))).returning();
    if (r) await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "recurring_invoice", entityId: id, before: r });
  });
  refresh();
  redirect("/rechnungen/abos");
}

/** Übernimmt die Positionen eines Entwurfs aus dem Abo als neue Vorlage (z. B. nach einer Preisänderung). */
export async function adoptLinesFromDraft(documentId: string) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(documentId)) return;
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, documentId), eq(documents.organizationId, organization.id)));
  if (!doc?.recurringId) return;
  const lines = await db.select().from(documentLines).where(eq(documentLines.documentId, doc.id)).orderBy(asc(documentLines.position));
  if (lines.length === 0) return;
  const [before] = await db.select().from(recurringInvoices).where(and(eq(recurringInvoices.id, doc.recurringId), eq(recurringInvoices.organizationId, organization.id)));
  if (!before) return;
  const [after] = await db.update(recurringInvoices).set({ lines: linesForRecurring(lines), note: doc.note, updatedAt: new Date() })
    .where(eq(recurringInvoices.id, before.id)).returning();
  await audit(db, { organizationId: organization.id, userId: user.id, action: "update", entity: "recurring_invoice", entityId: before.id, before, after });
  refresh(before.id);
  revalidatePath(`/rechnungen/${documentId}`);
}
