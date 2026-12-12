"use server";
import { and, eq } from "@kos/db";
import { appointments, documentLines, jobs } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject } from "@/lib/form";
import { requireOrganization } from "@/lib/session";
import { buildJob } from "./build";

export async function createJob(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const built = await buildJob(organization.id, formObject(form));
  if ("error" in built) return built.error;
  const id = await db.transaction(async (tx) => {
    const [j] = await tx.insert(jobs).values({ ...built.values, organizationId: organization.id, status: "done" }).returning();
    if (built.values.appointmentId) {
      await tx.update(appointments).set({ status: "done", updatedAt: new Date() })
        .where(and(eq(appointments.id, built.values.appointmentId), eq(appointments.organizationId, organization.id)));
    }
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "job", entityId: j?.id, after: j });
    return j!.id;
  });
  revalidatePath("/einsaetze");
  revalidatePath("/termine");
  // „Speichern und nächsten erfassen“: gleich das nächste Formular, vorbelegt nach diesem Einsatz
  revalidatePath("/heute");
  if (form.get("weiter") === "1") redirect(`/einsaetze/neu?von=${id}&gespeichert=1`);
  // Aus „Heute“ angelegt: zurück zur Tagesliste, dort geht es mit dem Protokoll weiter
  redirect(form.get("returnTo") === "/heute" ? "/heute" : "/einsaetze");
}

export async function updateJob(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const built = await buildJob(organization.id, formObject(form));
  if ("error" in built) return built.error;
  const where = and(eq(jobs.id, id), eq(jobs.organizationId, organization.id));
  const result = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(jobs).where(where);
    if (!before) return "Einsatz nicht gefunden";
    if (before.status === "invoiced") return "Abgerechnete Einsätze können nicht mehr geändert werden.";
    const [after] = await tx.update(jobs).set({ ...built.values, updatedAt: new Date() }).where(where).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "job", entityId: id, before, after });
    return null;
  });
  if (result) return { error: result, values: formObject(form) };
  revalidatePath("/einsaetze");
  redirect("/einsaetze");
}

export async function deleteJob(id: string) {
  const { user, organization } = await requireOrganization();
  const kept = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(jobs).where(and(eq(jobs.id, id), eq(jobs.organizationId, organization.id))).for("update");
    if (!before) return false;
    if (before.status === "invoiced") return true;
    // Steht er in einem Rechnungsentwurf, erst dort herausnehmen (sonst hinge die Position ohne Einsatz in der Luft)
    const [line] = await tx.select({ id: documentLines.id }).from(documentLines).where(eq(documentLines.jobId, id)).limit(1);
    if (line) return true;
    await tx.delete(jobs).where(eq(jobs.id, id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "job", entityId: id, before });
    return false;
  });
  revalidatePath("/einsaetze");
  redirect(kept ? `/einsaetze/${id}` : "/einsaetze");
}
