import { and, asc, eq, sql } from "@kos/db";
import { files, handovers } from "@kos/db/schema";
import { db } from "./db";
import type { HandoverKind } from "./handover-labels";

export type Handover = typeof handovers.$inferSelect;
export type HandoverPhoto = { id: string; name: string; mimeType: string; sizeBytes: number };

/** Protokolle eines Einsatzes mit der Zahl ihrer Fotos, Abholung zuerst. */
export async function handoversForJob(organizationId: string, jobId: string) {
  const rows = await db
    .select({ h: handovers, photos: sql<number>`(select count(*) from ${files} f where f.handover_id = "handovers"."id")::int` })
    .from(handovers)
    .where(and(eq(handovers.jobId, jobId), eq(handovers.organizationId, organizationId)));
  return rows.sort((a, b) => (a.h.kind === b.h.kind ? 0 : a.h.kind === "pickup" ? -1 : 1));
}

/** Ein Protokoll mit seinen Fotos in der Reihenfolge, in der sie aufgenommen wurden (Foto 1, 2, …). */
export async function loadHandover(organizationId: string, jobId: string, kind: HandoverKind) {
  const [h] = await db.select().from(handovers)
    .where(and(eq(handovers.organizationId, organizationId), eq(handovers.jobId, jobId), eq(handovers.kind, kind)));
  if (!h) return null;
  const photos: HandoverPhoto[] = await db
    .select({ id: files.id, name: files.name, mimeType: files.mimeType, sizeBytes: files.sizeBytes })
    .from(files)
    .where(and(eq(files.handoverId, h.id), eq(files.organizationId, organizationId)))
    .orderBy(asc(files.createdAt), asc(files.id));
  return { h, photos };
}

/** Fotos mit Inhalt fürs PDF */
export async function handoverPhotoContents(organizationId: string, handoverId: string) {
  return db
    .select({ id: files.id, name: files.name, mimeType: files.mimeType, content: files.content })
    .from(files)
    .where(and(eq(files.handoverId, handoverId), eq(files.organizationId, organizationId)))
    .orderBy(asc(files.createdAt), asc(files.id));
}
