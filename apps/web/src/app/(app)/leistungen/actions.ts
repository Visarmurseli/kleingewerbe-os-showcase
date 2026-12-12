"use server";
import { and, eq } from "@kos/db";
import { services } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { requireOrganization } from "@/lib/session";
import { serviceInput } from "./schema";

export async function createService(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = serviceInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const { price, ...data } = parsed.data;
  await db.transaction(async (tx) => {
    const [s] = await tx.insert(services).values({ ...data, priceNetCents: price, organizationId: organization.id }).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "service", entityId: s?.id, after: s });
  });
  revalidatePath("/leistungen");
  return { ok: Date.now() };
}

export async function updateService(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = serviceInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const { price, ...data } = parsed.data;
  const where = and(eq(services.id, id), eq(services.organizationId, organization.id));
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(services).where(where);
    if (!before) throw new Error("Leistung nicht gefunden");
    const [after] = await tx.update(services).set({ ...data, priceNetCents: price, updatedAt: new Date() }).where(where).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "service", entityId: id, before, after });
  });
  revalidatePath("/leistungen");
  redirect("/leistungen");
}

export async function setServiceActive(id: string, active: boolean) {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    const [s] = await tx
      .update(services)
      .set({ active, updatedAt: new Date() })
      .where(and(eq(services.id, id), eq(services.organizationId, organization.id)))
      .returning();
    if (s) await audit(tx, { organizationId: organization.id, userId: user.id, action: active ? "activate" : "deactivate", entity: "service", entityId: id });
  });
  revalidatePath("/leistungen");
}
