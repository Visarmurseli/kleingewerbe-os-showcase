"use server";
import { eq } from "@kos/db";
import { calendarFeeds } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { newFeedToken } from "@/lib/calendar-feed";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";

/** Legt den Abo-Link an oder ersetzt ihn durch einen neuen (der alte funktioniert dann nicht mehr). */
export async function createFeed() {
  const { user, organization } = await requireOrganization();
  const token = newFeedToken();
  await db.transaction(async (tx) => {
    const [old] = await tx.select({ id: calendarFeeds.id }).from(calendarFeeds).where(eq(calendarFeeds.organizationId, organization.id));
    await tx.insert(calendarFeeds).values({ organizationId: organization.id, token })
      .onConflictDoUpdate({ target: calendarFeeds.organizationId, set: { token, lastFetchedAt: null, updatedAt: new Date() } });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: old ? "renew" : "create", entity: "calendar_feed" });
  });
  revalidatePath("/einstellungen/kalender");
}

export async function deleteFeed() {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    await tx.delete(calendarFeeds).where(eq(calendarFeeds.organizationId, organization.id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "calendar_feed" });
  });
  revalidatePath("/einstellungen/kalender");
}
