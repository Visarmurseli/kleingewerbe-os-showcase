"use server";
import { eq } from "@kos/db";
import { organizations } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { requireOrganization } from "@/lib/session";
import { COMPANY_PARTS, type CompanyPart } from "./schema";

/** Speichert einen Teil der Firmendaten (Firmendaten, Steuer oder Bank); die übrigen Felder bleiben, wie sie sind. */
export async function updateCompany(part: CompanyPart, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = COMPANY_PARTS[part].safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const data = parsed.data;
  await db.transaction(async (tx) => {
    const [after] = await tx
      .update(organizations)
      .set({
        ...data,
        ...("taxMode" in data && data.taxMode !== organization.taxMode ? { taxModeSince: new Date().toISOString().slice(0, 10) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, organization.id))
      .returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "organization", entityId: organization.id, before: organization, after });
  });
  revalidatePath("/", "layout");
  return { ok: Date.now() };
}
