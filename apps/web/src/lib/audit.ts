import { auditLog } from "@kos/db/schema";
import { db } from "./db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Schreibt einen Eintrag ins Audit-Log (GoBD: Nachvollziehbarkeit). */
export async function audit(
  tx: Tx | typeof db,
  entry: { organizationId: string; userId: string; action: string; entity: string; entityId?: string; before?: unknown; after?: unknown },
) {
  await tx.insert(auditLog).values({
    organizationId: entry.organizationId,
    userId: entry.userId,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}
