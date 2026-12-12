import type { Metadata } from "next";
import { and, eq } from "@kos/db";
import { services } from "@kos/db/schema";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";
import { updateService } from "../actions";
import { ServiceForm } from "../service-form";
import { BackLink } from "@/components/form";

export const metadata: Metadata = { title: "Leistung" };

export default async function LeistungBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { organization } = await requireOrganization();
  const [s] = await db.select().from(services).where(and(eq(services.id, id), eq(services.organizationId, organization.id)));
  if (!s) notFound();
  return (
    <main className="mx-auto max-w-3xl p-6">
      <BackLink href="/leistungen">Leistungen</BackLink>
      <h1 className="mb-6 page-title">Leistung bearbeiten</h1>
      <p className="mb-4 text-sm text-neutral-600">Änderungen gelten nur für neue Rechnungen. Bestehende Rechnungen bleiben unverändert.</p>
      <ServiceForm action={updateService.bind(null, s.id)} values={s} submitLabel="Speichern" defaultVatRate={19} ku={organization.taxMode === "kleinunternehmer"} />
    </main>
  );
}
