import { and, eq } from "@kos/db";
import { dunningNotices } from "@kos/db/schema";
import { db } from "@/lib/db";
import { dunningPdf, pdfResponse } from "@/lib/document-pdf";
import { isUuid } from "@/lib/ids";
import { loadDocument } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";

/** PDF einer Zahlungserinnerung oder Mahnung. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; nid: string }> }) {
  const { id, nid } = await params;
  if (!isUuid(id) || !isUuid(nid)) return new Response("Nicht gefunden", { status: 404 });
  const { organization } = await requireOrganization();
  const data = await loadDocument(organization.id, id);
  const [n] = await db.select().from(dunningNotices)
    .where(and(eq(dunningNotices.id, nid), eq(dunningNotices.documentId, id), eq(dunningNotices.organizationId, organization.id)));
  if (!data || !n) return new Response("Nicht gefunden", { status: 404 });
  const { bytes, filename } = await dunningPdf(data, n);
  return pdfResponse(bytes, filename);
}
