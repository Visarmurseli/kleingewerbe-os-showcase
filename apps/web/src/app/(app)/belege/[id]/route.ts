import { and, eq } from "@kos/db";
import { files } from "@kos/db/schema";
import { db } from "@/lib/db";
import { isDownloadOnly } from "@/lib/files";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";

/** Liefert einen gespeicherten Beleg aus, nur für die eigene Firma. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return new Response("Nicht gefunden", { status: 404 });
  const { organization } = await requireOrganization();
  const [f] = await db.select().from(files).where(and(eq(files.id, id), eq(files.organizationId, organization.id)));
  if (!f?.content) return new Response("Nicht gefunden", { status: 404 });
  const safeName = f.name.replace(/[^\w.\- äöüÄÖÜß]/g, "_");
  return new Response(new Uint8Array(f.content), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": `${isDownloadOnly(f.mimeType) ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(safeName)}`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      // XML nie als aktive Seite ausführen; PDF und Bilder brauchen den Browser-Viewer.
      ...(f.mimeType.includes("xml") ? { "Content-Security-Policy": "default-src 'none'; sandbox" } : {}),
    },
  });
}
