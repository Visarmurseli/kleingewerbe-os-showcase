import { and, asc, eq, inArray, sql } from "@kos/db";
import { customers, handovers, jobs, type organizations } from "@kos/db/schema";
import { db } from "./db";
import { type HandoverKind, kindLabel } from "./handover-labels";
import { renderHandoverPdf } from "./handover-pdf";
import { handoverPhotoContents, loadHandover } from "./handovers";

type Organization = typeof organizations.$inferSelect;

/** Dateiname ohne Umlaute und Sonderzeichen, z. B. Protokoll-Abholung-LB-UP-26.pdf */
function filename(kind: HandoverKind, plate: string | null, prefix?: string) {
  const p = (plate ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return [prefix, "Protokoll", kindLabel(kind).replace("Ü", "Ue"), p].filter(Boolean).join("-") + ".pdf";
}

/** PDF eines abgeschlossenen Protokolls; null, wenn es keins gibt oder es noch offen ist. */
export async function handoverPdf(organization: Organization, jobId: string, kind: HandoverKind, prefix?: string) {
  const [row] = await db.select({ job: jobs, customer: customers.name }).from(jobs)
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(and(eq(jobs.id, jobId), eq(jobs.organizationId, organization.id)));
  const data = row ? await loadHandover(organization.id, jobId, kind) : null;
  if (!row || !data?.h.completedAt) return null;
  const [other, photos] = await Promise.all([
    loadHandover(organization.id, jobId, kind === "pickup" ? "delivery" : "pickup"),
    handoverPhotoContents(organization.id, data.h.id),
  ]);
  const bytes = await renderHandoverPdf({
    h: data.h, otherKm: other?.h.odometerKm ?? null, seller: organization, customer: row.customer, job: row.job, photos,
  });
  return { bytes, filename: filename(kind, data.h.licensePlate, prefix) };
}

/** Abgeschlossene Protokolle zu Einsätzen (für die Rechnungs-Mail), Abholung vor Übergabe. */
export async function completedHandovers(organizationId: string, jobIds: string[]) {
  if (jobIds.length === 0) return [];
  return db.select({ jobId: handovers.jobId, kind: handovers.kind }).from(handovers)
    .where(and(eq(handovers.organizationId, organizationId), inArray(handovers.jobId, jobIds), sql`${handovers.completedAt} is not null`))
    .orderBy(asc(handovers.kind));
}
