"use server";
import { nextDue, todayLocal } from "@kos/core";
import { and, eq } from "@kos/db";
import { deadlines } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";
import { deadlineInput } from "./schema";

function refresh() {
  revalidatePath("/fristen");
  revalidatePath("/");
}

export async function saveDeadline(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = deadlineInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const values = parsed.data;
  await db.transaction(async (tx) => {
    if (id && isUuid(id)) {
      const [before] = await tx.select().from(deadlines).where(and(eq(deadlines.id, id), eq(deadlines.organizationId, organization.id)));
      if (!before) return;
      const [after] = await tx.update(deadlines).set({ ...values, updatedAt: new Date() }).where(eq(deadlines.id, id)).returning();
      await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "deadline", entityId: id, before, after });
    } else {
      const [row] = await tx.insert(deadlines).values({ ...values, organizationId: organization.id }).returning();
      await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "deadline", entityId: row!.id, after: row });
    }
  });
  refresh();
  redirect("/fristen");
}

/** Erledigt: wiederkehrende Frist rückt weiter, einmalige wird archiviert. */
export async function completeDeadline(id: string) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id)) return;
  const today = todayLocal();
  await db.transaction(async (tx) => {
    const [d] = await tx.select().from(deadlines).where(and(eq(deadlines.id, id), eq(deadlines.organizationId, organization.id))).for("update");
    if (!d || d.archivedAt) return;
    const next = nextDue(d, today);
    const [after] = await tx.update(deadlines)
      .set(next ? { dueOn: next, lastDoneOn: today, updatedAt: new Date() } : { lastDoneOn: today, archivedAt: new Date(), updatedAt: new Date() })
      .where(eq(deadlines.id, id)).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "complete", entity: "deadline", entityId: id, before: d, after });
  });
  refresh();
}

export async function deleteDeadline(id: string) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id)) return;
  await db.transaction(async (tx) => {
    const [d] = await tx.delete(deadlines).where(and(eq(deadlines.id, id), eq(deadlines.organizationId, organization.id))).returning();
    if (d) await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "deadline", entityId: id, before: d });
  });
  refresh();
  redirect("/fristen");
}
