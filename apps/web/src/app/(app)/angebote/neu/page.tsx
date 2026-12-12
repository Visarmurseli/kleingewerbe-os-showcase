import type { Metadata } from "next";
import { and, asc, eq, sql } from "@kos/db";
import { customers } from "@kos/db/schema";
import Link from "next/link";
import { BackLink, Panel, Select } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";
import { createDraft } from "../../rechnungen/actions";

export const metadata: Metadata = { title: "Neues Angebot" };

export default async function NeuesAngebot({ searchParams }: { searchParams: Promise<{ kunde?: string }> }) {
  const { kunde } = await searchParams;
  const { organization } = await requireOrganization();
  const all = await db.select({ id: customers.id, name: customers.name, number: customers.customerNumber }).from(customers)
    .where(and(eq(customers.organizationId, organization.id), sql`${customers.archivedAt} is null`)).orderBy(asc(customers.name));
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <BackLink href="/angebote">Angebote</BackLink>
      <h1 className="page-title">Neues Angebot</h1>
      <Panel title="Für welchen Kunden?">
        {all.length === 0 ? (
          <p className="text-sm text-neutral-600">Lege zuerst einen <Link href="/kunden/neu" className="link">Kunden</Link> an.</p>
        ) : (
          <form action={createDraft} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="kind" value="quote" />
            <div className="min-w-60 flex-1">
              <Select label="Kunde" name="customerId" defaultValue={kunde ?? ""} required>
                <option value="" disabled>Kunde wählen</option>
                {all.map((c) => <option key={c.id} value={c.id}>{c.name}{c.number ? ` (${c.number})` : ""}</option>)}
              </Select>
            </div>
            <SubmitButton variant="primary">Entwurf anlegen</SubmitButton>
          </form>
        )}
      </Panel>
    </main>
  );
}
