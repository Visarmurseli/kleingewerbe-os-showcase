"use server";
import { and, eq } from "@kos/db";
import { inboxItems } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";

/** Kein Beleg (z. B. Newsletter mit Anhang) oder wieder zurückholen. */
export async function setInboxStatus(id: string, status: "new" | "dismissed") {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id)) return;
  await db.transaction(async (tx) => {
    const [row] = await tx.update(inboxItems).set({ status, updatedAt: new Date() })
      .where(and(eq(inboxItems.id, id), eq(inboxItems.organizationId, organization.id), eq(inboxItems.status, status === "new" ? "dismissed" : "new")))
      .returning({ id: inboxItems.id });
    if (row) await audit(tx, { organizationId: organization.id, userId: user.id, action: status === "new" ? "restore" : "dismiss", entity: "inbox_item", entityId: id });
  });
  revalidatePath("/ausgaben/eingang");
  revalidatePath("/ausgaben");
  revalidatePath("/");
  // Nach dem Verwerfen steht der nächste Beleg rechts, der Toast bestätigt.
  if (status === "dismissed") redirect("/ausgaben/eingang?verworfen=1");
}
