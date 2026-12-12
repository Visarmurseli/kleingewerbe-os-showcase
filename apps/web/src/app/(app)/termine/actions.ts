"use server";
import { and, eq } from "@kos/db";
import { localToUtc } from "@kos/core";
import { addresses, appointments, customers, services } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { requireOrganization } from "@/lib/session";
import { appointmentInput } from "./schema";

/** Prüft, dass verknüpfte Datensätze zur eigenen Firma gehören, und baut die Werte. */
async function buildValues(organizationId: string, raw: Record<string, string>) {
  const parsed = appointmentInput.safeParse(raw);
  if (!parsed.success) return { error: toFieldErrors(parsed.error, raw) } as const;
  const d = parsed.data;
  if (d.customerId) {
    const [c] = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, d.customerId), eq(customers.organizationId, organizationId)));
    if (!c) return { error: { error: "Kunde nicht gefunden", values: raw } } as const;
  }
  let location = d.location;
  if (d.addressId) {
    const [a] = await db.select().from(addresses).where(and(eq(addresses.id, d.addressId), eq(addresses.organizationId, organizationId)));
    if (!a) return { error: { error: "Adresse nicht gefunden", values: raw } } as const;
    location = `${a.street}, ${a.postalCode} ${a.city}`;
  }
  if (d.serviceId) {
    const [s] = await db.select({ id: services.id }).from(services).where(and(eq(services.id, d.serviceId), eq(services.organizationId, organizationId)));
    if (!s) return { error: { error: "Leistung nicht gefunden", values: raw } } as const;
  }
  return {
    values: {
      customerId: d.customerId,
      title: d.title,
      startsAt: localToUtc(d.date, d.from),
      endsAt: localToUtc(d.date, d.to),
      addressId: d.addressId,
      location,
      toLocation: d.toLocation,
      serviceId: d.serviceId,
      notes: d.notes,
    },
    date: d.date,
  } as const;
}

export async function createAppointment(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const built = await buildValues(organization.id, formObject(form));
  if ("error" in built) return built.error;
  await db.transaction(async (tx) => {
    const [a] = await tx.insert(appointments).values({ ...built.values, organizationId: organization.id }).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "appointment", entityId: a?.id, after: a });
  });
  revalidatePath("/termine");
  redirect(`/termine?woche=${built.date}`);
}

export async function updateAppointment(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const built = await buildValues(organization.id, formObject(form));
  if ("error" in built) return built.error;
  const where = and(eq(appointments.id, id), eq(appointments.organizationId, organization.id));
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(appointments).where(where);
    if (!before) throw new Error("Termin nicht gefunden");
    const [after] = await tx.update(appointments).set({ ...built.values, updatedAt: new Date() }).where(where).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "appointment", entityId: id, before, after });
  });
  revalidatePath("/termine");
  redirect(`/termine?woche=${built.date}`);
}

export async function setAppointmentStatus(id: string, status: "planned" | "done" | "cancelled") {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    const [a] = await tx
      .update(appointments)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(appointments.id, id), eq(appointments.organizationId, organization.id)))
      .returning();
    if (a) await audit(tx, { organizationId: organization.id, userId: user.id, action: `status:${status}`, entity: "appointment", entityId: id });
  });
  revalidatePath("/termine");
  revalidatePath(`/termine/${id}`);
  revalidatePath("/heute");
}
