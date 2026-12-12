import type { Metadata } from "next";
import { and, eq } from "@kos/db";
import { customers } from "@kos/db/schema";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/ids";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";
import { updateCustomer } from "../../actions";
import { CustomerForm } from "../../customer-form";
import { BackLink } from "@/components/form";

export const metadata: Metadata = { title: "Kunde bearbeiten" };

export default async function KundeBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { organization } = await requireOrganization();
  const [c] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, id), eq(customers.organizationId, organization.id)))
    .limit(1);
  if (!c) notFound();

  return (
    <main className="mx-auto max-w-3xl p-6">
      <BackLink href={`/kunden/${c.id}`}>Zurück zum Kunden</BackLink>
      <h1 className="mb-6 page-title">{c.name} bearbeiten</h1>
      <CustomerForm action={updateCustomer.bind(null, c.id)} values={c} submitLabel="Speichern" ku={organization.taxMode === "kleinunternehmer"} />
    </main>
  );
}
