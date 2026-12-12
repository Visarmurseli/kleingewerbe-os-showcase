import { pdfResponse } from "@/lib/document-pdf";
import { handoverPdf } from "@/lib/handover-document";
import { kindFromSlug } from "@/lib/handover-labels";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";

/** PDF eines abgeschlossenen Übergabeprotokolls. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; art: string }> }) {
  const { id, art } = await params;
  const kind = kindFromSlug(art);
  if (!isUuid(id) || !kind) return new Response("Nicht gefunden", { status: 404 });
  const { organization } = await requireOrganization();
  const pdf = await handoverPdf(organization, id, kind);
  if (!pdf) return new Response("Kein abgeschlossenes Protokoll", { status: 404 });
  return pdfResponse(pdf.bytes, pdf.filename);
}
