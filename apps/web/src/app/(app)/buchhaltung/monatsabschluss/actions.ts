"use server";
import { isMonth, monthBounds, monthOf, todayLocal } from "@kos/core";
import { and, eq } from "@kos/db";
import { monthClosings } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { applyMatch } from "@/lib/bank";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { loadMonthClose, monthBankSuggestions } from "@/lib/month-close";
import { requireOrganization } from "@/lib/session";

function refresh() {
  revalidatePath("/buchhaltung/monatsabschluss");
  revalidatePath("/buchhaltung");
  revalidatePath("/");
}

/** Übernimmt alle sicheren Vorschläge der Kontoumsätze dieses Monats in einem Rutsch. */
export async function confirmMonthSuggestions(month: string) {
  const { user, organization } = await requireOrganization();
  if (!isMonth(month)) return;
  const { from, to } = monthBounds(month);
  let done = 0;
  for (const s of await monthBankSuggestions(organization.id, from, to)) {
    // Jede Zuordnung für sich: ein Fehler hält die übrigen nicht auf
    const err = await db.transaction((tx) => applyMatch(tx, {
      organizationId: organization.id, userId: user.id, bankTransactionId: s.tx.id, kind: s.candidate.kind, targetId: s.candidate.id,
    }));
    if (!err) done++;
  }
  refresh();
  revalidatePath("/buchhaltung/bank");
  revalidatePath("/rechnungen");
  revalidatePath("/ausgaben");
  revalidatePath("/einnahmen");
  redirect(`/buchhaltung/monatsabschluss?monat=${month}&schritt=2&zugeordnet=${done}`);
}

/** Hält fest, dass der Monat durchgesehen ist, samt dem, was dabei noch offen war. */
export async function closeMonth(month: string) {
  const { user, organization } = await requireOrganization();
  if (!isMonth(month) || month >= monthOf(todayLocal())) return;
  const mc = await loadMonthClose(organization, month);
  const summary = Object.fromEntries(mc.checks.filter((c) => c.count > 0).map((c) => [c.key, c.count]));
  await db.transaction(async (tx) => {
    const [row] = await tx.insert(monthClosings).values({ organizationId: organization.id, month, closedBy: user.id, summary })
      .onConflictDoNothing().returning({ id: monthClosings.id });
    if (row) await audit(tx, { organizationId: organization.id, userId: user.id, action: "close", entity: "month", entityId: row.id, after: { month, summary } });
  });
  refresh();
  redirect(`/buchhaltung/monatsabschluss?monat=${month}&schritt=5&abgeschlossen=1`);
}

export async function reopenMonth(month: string) {
  const { user, organization } = await requireOrganization();
  if (!isMonth(month)) return;
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(monthClosings).where(and(eq(monthClosings.organizationId, organization.id), eq(monthClosings.month, month))).returning();
    if (row) await audit(tx, { organizationId: organization.id, userId: user.id, action: "reopen", entity: "month", entityId: row.id, before: row });
  });
  refresh();
}
