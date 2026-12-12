"use server";
import { and, asc, eq, sql } from "@kos/db";
import { files, inboxItems } from "@kos/db/schema";
import { db } from "@/lib/db";
import { checkUpload, mimeOf } from "@/lib/files";
import { isUuid } from "@/lib/ids";
import { type Recognition, recognizeReceipt } from "@/lib/receipt-recognition";
import { requireOrganization } from "@/lib/session";

export type RecognizeResult = Recognition | { error: string };

/**
 * Liest einen Beleg aus: entweder eine gerade gewählte Datei oder die Anhänge einer Mail im Belegeingang.
 * Speichert nichts außer dem Ergebnis beim Belegeingang, damit die Erkennung dort nur einmal läuft.
 */
export async function recognizeAction(form: FormData): Promise<RecognizeResult> {
  const { organization } = await requireOrganization();
  const known = await db.execute<{ name: string }>(sql`
    select distinct on (lower(supplier)) supplier as name from expenses
    where organization_id = ${organization.id} and cancelled_at is null
    order by lower(supplier), created_at desc limit 500`);
  const ctx = {
    organizationId: organization.id,
    ownNames: [organization.name, organization.ownerName].filter((n): n is string => !!n),
    knownSuppliers: [...known].map((k) => k.name),
  };

  const inboxId = String(form.get("inboxItemId") ?? "");
  if (isUuid(inboxId)) {
    const [item] = await db.select().from(inboxItems).where(and(eq(inboxItems.id, inboxId), eq(inboxItems.organizationId, organization.id)));
    if (!item) return { error: "Die Mail ist nicht mehr im Belegeingang." };
    if (item.recognized) return item.recognized as Recognition;
    const attachments = await db.select({ content: files.content, mimeType: files.mimeType }).from(files)
      .where(and(eq(files.inboxItemId, item.id), eq(files.organizationId, organization.id))).orderBy(asc(files.createdAt));
    // PDF vor Foto: Rechnungen kommen meist als PDF, Fotos in Mails sind oft nur Logos.
    const ordered = [...attachments].sort((a, b) => Number(b.mimeType === "application/pdf") - Number(a.mimeType === "application/pdf"));
    let result: RecognizeResult = { error: "Im Anhang ist kein lesbarer Beleg." };
    for (const a of ordered) {
      if (!a.content) continue;
      const r = await recognizeReceipt(a.content, a.mimeType, ctx);
      if ("source" in r && Object.keys(r.fields).length) { result = r; break; }
      if (!("source" in result)) result = r;
    }
    // Merken, damit es beim nächsten Öffnen nicht noch einmal läuft. Nicht, wenn die KI gerade ausfiel: dann später erneut versuchen.
    if ("source" in result && !result.note) await db.update(inboxItems).set({ recognized: result, updatedAt: new Date() }).where(eq(inboxItems.id, item.id));
    return result;
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Kein Beleg gewählt." };
  const problem = checkUpload(file);
  if (problem) return { error: problem };
  return recognizeReceipt(Buffer.from(await file.arrayBuffer()), mimeOf(file), ctx);
}
