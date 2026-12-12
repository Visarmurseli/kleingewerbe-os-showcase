"use server";
import { eq } from "@kos/db";
import { memberships, numberSequences, organizations } from "@kos/db/schema";
import { redirect } from "next/navigation";
import { bankInput, firmaInput, steuerBasisInput } from "@/app/(app)/einstellungen/firma/schema";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { findOrganization, requireSession } from "@/lib/session";

const STEPS = {
  1: firmaInput.pick({ name: true, ownerName: true, street: true, postalCode: true, city: true }),
  2: steuerBasisInput,
  3: bankInput,
} as const;

/**
 * Ein Schritt der Einrichtung (Konzept v3, E2): 1 Firma legt die Firma an (beim ersten Mal mit Nummernkreisen),
 * 2 Steuer und 3 Bank ergänzen sie. Danach geht es zum nächsten Schritt bzw. zur Startseite.
 */
export async function saveSetupStep(step: 1 | 2 | 3, _: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const raw = formObject(form);
  const parsed = STEPS[step].safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const data = parsed.data;
  const found = await findOrganization(s.user.id);

  if (!found) {
    if (!("name" in data)) redirect("/einrichtung");
    const year = new Date().getFullYear();
    await db.transaction(async (tx) => {
      const [org] = await tx.insert(organizations).values({ ...data, taxMode: "kleinunternehmer" }).returning({ id: organizations.id });
      if (!org) throw new Error("Firma konnte nicht angelegt werden");
      await tx.insert(memberships).values({ organizationId: org.id, userId: s.user.id, role: "owner" });
      await tx.insert(numberSequences).values([
        { organizationId: org.id, kind: "invoice", prefix: "RE", year },
        { organizationId: org.id, kind: "quote", prefix: "AN", year },
        { organizationId: org.id, kind: "credit_note", prefix: "GS", year },
        { organizationId: org.id, kind: "cancellation", prefix: "ST", year },
      ]);
    });
  } else {
    const before = found.organization;
    await db.transaction(async (tx) => {
      const [after] = await tx.update(organizations).set({ ...data, updatedAt: new Date() }).where(eq(organizations.id, before.id)).returning();
      await audit(tx, { organizationId: before.id, userId: s.user.id, action: "update", entity: "organization", entityId: before.id, before, after });
    });
  }
  redirect(step === 3 ? "/" : `/einrichtung?schritt=${step + 1}`);
}
