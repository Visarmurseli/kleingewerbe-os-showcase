"use server";
import { defaultRetention, mayDelete, todayLocal } from "@kos/core";
import { and, eq, sql } from "@kos/db";
import { customers, files, records } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { checkUpload, storeFile } from "@/lib/files";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";
import { MAX_TOTAL_BYTES, MAX_TOTAL_MB } from "@/lib/upload-limits";
import { recordInput } from "./schema";

const MAX_FILES = 10;

function uploads(form: FormData): File[] {
  return form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
}

function retentionFields(d: z.infer<typeof recordInput>) {
  if (d.retention === "auto") return defaultRetention(d.category, d.documentDate);
  if (d.retention === "forever") return { retainUntil: null, keepForever: true };
  if (d.retention === "none") return { retainUntil: null, keepForever: false };
  return { retainUntil: d.retainUntil, keepForever: false };
}

async function customerOk(organizationId: string, customerId: string | null) {
  if (!customerId) return true;
  const [c] = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), eq(customers.organizationId, organizationId)));
  return !!c;
}

function refresh(id?: string, customerId?: string | null) {
  revalidatePath("/unterlagen");
  if (id) revalidatePath(`/unterlagen/${id}`);
  if (customerId) revalidatePath(`/kunden/${customerId}`);
}

export async function createRecord(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const fs = uploads(form);
  // Ohne Titel: Dateiname der ersten Datei ohne Endung.
  if (!raw.title?.trim() && fs[0]) raw.title = fs[0].name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 200);
  const parsed = recordInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const d = parsed.data;
  if (fs.length === 0) return { error: "Bitte mindestens eine Datei auswählen.", fieldErrors: { files: "Datei fehlt" }, values: raw };
  if (fs.length > MAX_FILES) return { error: `Höchstens ${MAX_FILES} Dateien auf einmal.`, values: raw };
  if (fs.reduce((s, f) => s + f.size, 0) > MAX_TOTAL_BYTES) return { error: `Zusammen höchstens ${MAX_TOTAL_MB} MB auf einmal.`, values: raw };
  for (const f of fs) {
    const err = checkUpload(f, { office: true });
    if (err) return { error: err, fieldErrors: { files: err }, values: raw };
  }
  if (d.documentDate > todayLocal()) return { error: "Das Datum liegt in der Zukunft.", fieldErrors: { documentDate: "Datum prüfen" }, values: raw };
  if (!(await customerOk(organization.id, d.customerId))) return { error: "Kunde nicht gefunden.", values: raw };

  const id = await db.transaction(async (tx) => {
    const [r] = await tx.insert(records).values({
      organizationId: organization.id, title: d.title, category: d.category, customerId: d.customerId,
      documentDate: d.documentDate, note: d.note, ...retentionFields(d),
    }).returning();
    for (const f of fs) await storeFile(tx, organization.id, f, { recordId: r!.id });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "record", entityId: r!.id, after: { ...r, files: fs.map((f) => f.name) } });
    return r!.id;
  });
  refresh(id, d.customerId);
  redirect(`/unterlagen/${id}`);
}

export async function updateRecord(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = recordInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const d = parsed.data;
  if (!(await customerOk(organization.id, d.customerId))) return { error: "Kunde nicht gefunden.", values: raw };
  const error = await db.transaction(async (tx) => {
    const where = and(eq(records.id, id), eq(records.organizationId, organization.id), sql`${records.deletedAt} is null`);
    const [before] = await tx.select().from(records).where(where).for("update");
    if (!before) return "Unterlage nicht gefunden.";
    const [after] = await tx.update(records).set({
      title: d.title, category: d.category, customerId: d.customerId, documentDate: d.documentDate, note: d.note,
      ...retentionFields(d), updatedAt: new Date(),
    }).where(where).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "record", entityId: id, before, after });
    refresh(id, before.customerId);
    return null;
  });
  if (error) return { error, values: raw };
  refresh(id, d.customerId);
  return { ok: Date.now() };
}

export async function addFiles(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const fs = uploads(form);
  if (fs.length === 0) return { error: "Bitte eine Datei auswählen." };
  if (fs.length > MAX_FILES) return { error: `Höchstens ${MAX_FILES} Dateien auf einmal.` };
  if (fs.reduce((s, f) => s + f.size, 0) > MAX_TOTAL_BYTES) return { error: `Zusammen höchstens ${MAX_TOTAL_MB} MB auf einmal.` };
  for (const f of fs) {
    const err = checkUpload(f, { office: true });
    if (err) return { error: err };
  }
  const error = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(records)
      .where(and(eq(records.id, id), eq(records.organizationId, organization.id), sql`${records.deletedAt} is null`)).for("update");
    if (!r) return "Unterlage nicht gefunden.";
    for (const f of fs) await storeFile(tx, organization.id, f, { recordId: id });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "add_files", entity: "record", entityId: id, after: { files: fs.map((f) => f.name) } });
    return null;
  });
  if (error) return { error };
  refresh(id);
  return { ok: Date.now() };
}

/** Löscht eine Unterlage samt Dateien, aber nur, wenn keine Aufbewahrungsfrist mehr läuft. */
export async function deleteRecord(id: string, _: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id)) return { error: "Unterlage nicht gefunden." };
  const error = await db.transaction(async (tx) => {
    const where = and(eq(records.id, id), eq(records.organizationId, organization.id), sql`${records.deletedAt} is null`);
    const [r] = await tx.select().from(records).where(where).for("update");
    if (!r) return "Unterlage nicht gefunden.";
    if (!mayDelete(r, todayLocal())) return "Die Aufbewahrungsfrist läuft noch. Löschen geht erst danach.";
    const gone = await tx.delete(files).where(and(eq(files.recordId, id), eq(files.organizationId, organization.id))).returning({ name: files.name, sha256: files.sha256 });
    await tx.update(records).set({ deletedAt: new Date(), updatedAt: new Date() }).where(where);
    // Im Audit-Log bleibt nachvollziehbar, was wann gelöscht wurde.
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "record", entityId: id, before: { ...r, files: gone } });
    refresh(id, r.customerId);
    return null;
  });
  if (error) return { error };
  redirect("/unterlagen");
}
