"use server";
import { addDays, todayLocal } from "@kos/core";
import { and, eq } from "@kos/db";
import { taskSnoozes } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";

const validKey = (key: unknown): key is string => typeof key === "string" && /^[a-z-]+(:[\w-]+)*$/.test(key) && key.length <= 200;

async function save(key: string, until: string | null) {
  const { organization } = await requireOrganization();
  await db.insert(taskSnoozes).values({ organizationId: organization.id, key, until })
    .onConflictDoUpdate({ target: [taskSnoozes.organizationId, taskSnoozes.key], set: { until, createdAt: new Date() } });
  revalidatePath("/", "layout");
}

/** Aufgabe bis einschließlich `until` ausblenden (frühestens morgen, höchstens ein Jahr) */
export async function snoozeTask(key: string, until: string) {
  const today = todayLocal();
  if (!validKey(key) || !/^\d{4}-\d{2}-\d{2}$/.test(until) || until <= today || until > addDays(today, 366)) throw new Error("Ungültige Eingabe");
  // Ausgeblendet bis zum Vortag, damit sie am gewählten Tag wieder da ist
  await save(key, addDays(until, -1));
}

/** Aufgabe als erledigt ausblenden, bis sich ihr Schlüssel ändert */
export async function completeTask(key: string) {
  if (!validKey(key)) throw new Error("Ungültige Eingabe");
  await save(key, null);
}

/** Rückgängig: Aufgabe wieder zeigen */
export async function restoreTask(key: string) {
  if (!validKey(key)) throw new Error("Ungültige Eingabe");
  const { organization } = await requireOrganization();
  await db.delete(taskSnoozes).where(and(eq(taskSnoozes.organizationId, organization.id), eq(taskSnoozes.key, key)));
  revalidatePath("/", "layout");
}
