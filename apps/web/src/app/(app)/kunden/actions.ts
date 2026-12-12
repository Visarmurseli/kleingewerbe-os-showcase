"use server";
import { and, eq, sql } from "@kos/db";
import { addresses, appointments, contacts, customers } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { requireOrganization } from "@/lib/session";
import { addressInput, contactInput, customerInput } from "./schema";

async function ownCustomer(organizationId: string, id: string) {
  const [c] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, id), eq(customers.organizationId, organizationId)))
    .limit(1);
  if (!c) throw new Error("Kunde nicht gefunden");
  return c;
}

export async function createCustomer(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = customerInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const { street, postalCode, city, hourlyRate, ...data } = parsed.data;
  if ((street || postalCode || city) && !(street && postalCode && city)) {
    return { error: "Bitte die Adresse vollständig ausfüllen oder leer lassen.", values: raw };
  }

  const id = await db.transaction(async (tx) => {
    // Kundennummer K-0001, K-0002, ... je Firma
    const [{ n }] = (await tx.execute(sql`
      select coalesce(max(substring(customer_number from 3)::int), 0) + 1 as n
      from customers where organization_id = ${organization.id} and customer_number ~ '^K-[0-9]+$'
    `)) as unknown as [{ n: number }];
    const [c] = await tx
      .insert(customers)
      .values({
        ...data,
        organizationId: organization.id,
        customerNumber: `K-${String(n).padStart(4, "0")}`,
        hourlyRateCents: hourlyRate,
      })
      .returning();
    if (!c) throw new Error("Kunde konnte nicht angelegt werden");
    if (street && postalCode && city) {
      await tx.insert(addresses).values({ organizationId: organization.id, customerId: c.id, kind: "billing", street, postalCode, city });
    }
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "customer", entityId: c.id, after: c });
    return c.id;
  });
  revalidatePath("/kunden");
  redirect(`/kunden/${id}`);
}

export async function updateCustomer(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const before = await ownCustomer(organization.id, id);
  const raw = formObject(form);
  const parsed = customerInput.omit({ street: true, postalCode: true, city: true }).safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const { hourlyRate, ...data } = parsed.data;

  await db.transaction(async (tx) => {
    const [after] = await tx
      .update(customers)
      .set({ ...data, hourlyRateCents: hourlyRate, updatedAt: new Date() })
      .where(and(eq(customers.id, id), eq(customers.organizationId, organization.id)))
      .returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "customer", entityId: id, before, after });
  });
  revalidatePath("/kunden");
  redirect(`/kunden/${id}`);
}

export async function setArchived(id: string, archived: boolean) {
  const { user, organization } = await requireOrganization();
  await ownCustomer(organization.id, id);
  await db.transaction(async (tx) => {
    await tx
      .update(customers)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
      .where(and(eq(customers.id, id), eq(customers.organizationId, organization.id)));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: archived ? "archive" : "unarchive", entity: "customer", entityId: id });
  });
  revalidatePath("/kunden");
  revalidatePath(`/kunden/${id}`);
}

export async function addContact(customerId: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  await ownCustomer(organization.id, customerId);
  const raw = formObject(form);
  const parsed = contactInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  await db.transaction(async (tx) => {
    const [c] = await tx.insert(contacts).values({ ...parsed.data, organizationId: organization.id, customerId }).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "contact", entityId: c?.id, after: c });
  });
  revalidatePath(`/kunden/${customerId}`);
  return { ok: Date.now() };
}

export async function removeContact(customerId: string, contactId: string) {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    const [c] = await tx
      .delete(contacts)
      .where(and(eq(contacts.id, contactId), eq(contacts.customerId, customerId), eq(contacts.organizationId, organization.id)))
      .returning();
    if (c) await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "contact", entityId: c.id, before: c });
  });
  revalidatePath(`/kunden/${customerId}`);
}

export async function addAddress(customerId: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  await ownCustomer(organization.id, customerId);
  const raw = formObject(form);
  const parsed = addressInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  await db.transaction(async (tx) => {
    const [a] = await tx.insert(addresses).values({ ...parsed.data, organizationId: organization.id, customerId }).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "address", entityId: a?.id, after: a });
  });
  revalidatePath(`/kunden/${customerId}`);
  return { ok: Date.now() };
}

export async function removeAddress(customerId: string, addressId: string) {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    // Termine behalten ihren Ort als Text, verlieren nur den Verweis
    await tx
      .update(appointments)
      .set({ addressId: null })
      .where(and(eq(appointments.addressId, addressId), eq(appointments.organizationId, organization.id)));
    const [a] = await tx
      .delete(addresses)
      .where(and(eq(addresses.id, addressId), eq(addresses.customerId, customerId), eq(addresses.organizationId, organization.id)))
      .returning();
    if (a) await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "address", entityId: a.id, before: a });
  });
  revalidatePath(`/kunden/${customerId}`);
}
