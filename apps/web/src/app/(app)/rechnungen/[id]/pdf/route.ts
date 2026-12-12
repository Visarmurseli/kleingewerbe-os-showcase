import { documentPdf, pdfResponse } from "@/lib/document-pdf";
import { isUuid } from "@/lib/ids";
import { loadDocument } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return new Response("Nicht gefunden", { status: 404 });
  const { organization } = await requireOrganization();
  const data = await loadDocument(organization.id, id);
  if (!data) return new Response("Nicht gefunden", { status: 404 });
  const { bytes, filename } = await documentPdf(organization, data);
  return pdfResponse(bytes, filename);
}
