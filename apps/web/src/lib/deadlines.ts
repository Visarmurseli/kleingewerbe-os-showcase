import { deadlineState, type DeadlineState } from "@kos/core";
import { and, asc, eq, sql } from "@kos/db";
import { deadlines } from "@kos/db/schema";
import { db } from "./db";

export type Deadline = typeof deadlines.$inferSelect;
export type DeadlineView = Deadline & { state: DeadlineState; actionOn: string; days: number };

/** Aktive Fristen mit Ampel, nach maßgeblichem Termin sortiert. */
export async function loadDeadlines(organizationId: string, today: string): Promise<DeadlineView[]> {
  const rows = await db.select().from(deadlines)
    .where(and(eq(deadlines.organizationId, organizationId), sql`${deadlines.archivedAt} is null`))
    .orderBy(asc(deadlines.dueOn));
  return rows.map((d) => ({ ...d, ...deadlineState(d, today) })).sort((a, b) => a.actionOn.localeCompare(b.actionOn));
}

/** Text für den maßgeblichen Termin, z. B. "Kündigen bis 30.11.2026" oder "Fällig am 30.04.2027". */
export function actionLabel(d: Pick<DeadlineView, "noticeMonths" | "kind">): string {
  if (d.noticeMonths > 0) return "Kündigen bis";
  if (d.kind === "fuehrerschein" || d.kind === "versicherung" || d.kind === "vertrag") return "Läuft ab am";
  return "Fällig am";
}
