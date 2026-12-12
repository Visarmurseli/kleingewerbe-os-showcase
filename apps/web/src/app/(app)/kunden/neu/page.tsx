import type { Metadata } from "next";
import { requireOrganization } from "@/lib/session";
import { createCustomer } from "../actions";
import { CustomerForm } from "../customer-form";
import { BackLink } from "@/components/form";

export const metadata: Metadata = { title: "Neuer Kunde" };

export default async function NeuerKunde() {
  const { organization } = await requireOrganization();
  return (
    <main className="mx-auto max-w-3xl p-6">
      <BackLink href="/kunden">Kunden</BackLink>
      <h1 className="mb-6 page-title">Neuer Kunde</h1>
      <CustomerForm action={createCustomer} withAddress submitLabel="Kunde anlegen" ku={organization.taxMode === "kleinunternehmer"} />
    </main>
  );
}
