import { buildXRechnungCII, xrechnungIssues } from "@kos/core";
import { isUuid } from "@/lib/ids";
import { loadDocument, toOutgoingEInvoice } from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";

/** XRechnung 3.0 (CII) zu einer festgeschriebenen Rechnung oder Stornorechnung. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return new Response("Nicht gefunden", { status: 404 });
  const { organization } = await requireOrganization();
  const data = await loadDocument(organization.id, id);
  if (!data) return new Response("Nicht gefunden", { status: 404 });
  if (data.doc.status === "draft" || !data.doc.number) return new Response("Erst festschreiben, dann gibt es die E-Rechnung.", { status: 409 });
  const inv = toOutgoingEInvoice(data.doc, data.lines, data.customer);
  const issues = xrechnungIssues(inv);
  if (issues.length) return new Response(`E-Rechnung nicht möglich:\n${issues.join("\n")}`, { status: 422, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(buildXRechnungCII(inv), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="XRechnung-${data.doc.number}.xml"`,
      "Cache-Control": "private, no-store",
    },
  });
}
