import type { Metadata } from "next";
import { asc, desc, eq } from "@kos/db";
import { formatEuro } from "@kos/core";
import { services } from "@kos/db/schema";
import Link from "next/link";
import { Panel } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";
import { createService, setServiceActive } from "./actions";
import { ServiceForm } from "./service-form";

export const metadata: Metadata = { title: "Leistungen" };

export default async function Leistungen() {
  const { organization } = await requireOrganization();
  const rows = await db
    .select()
    .from(services)
    .where(eq(services.organizationId, organization.id))
    .orderBy(desc(services.active), asc(services.name));
  const klein = organization.taxMode === "kleinunternehmer";

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <PageHeader title="Leistungen">
        Deine Preisliste. Auf Rechnungen und bei Einsätzen wählst du später einfach eine Leistung aus.
        {klein && " Als Kleinunternehmer wird keine Umsatzsteuer berechnet, der Steuersatz greift erst bei Regelbesteuerung."}
      </PageHeader>

      {rows.length > 0 && (
        <div className="overflow-x-auto card">
          <table className="w-full text-sm">
            <thead className="border-b border-neutral-200 text-left text-muted">
              <tr>
                <th className="px-4 py-2 font-normal">Bezeichnung</th>
                <th className="px-4 py-2 font-normal">Einheit</th>
                <th className="px-4 py-2 text-right font-normal">{klein ? "Preis" : "Preis netto"}</th>
                <th className="px-4 py-2 text-right font-normal">USt</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {rows.map((s) => (
                <tr key={s.id} className={s.active ? "" : "text-muted"}>
                  <td className="px-4 py-2">
                    <Link href={`/leistungen/${s.id}`} className="font-medium hover:underline">{s.name}</Link>
                    {s.description && <div className="text-xs text-muted">{s.description}</div>}
                  </td>
                  <td className="px-4 py-2">{s.unit}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatEuro(s.priceNetCents)}</td>
                  <td className="px-4 py-2 text-right">{s.vatRate} %</td>
                  <td className="px-4 py-2 text-right">
                    <form action={setServiceActive.bind(null, s.id, !s.active)}>
                      <button className="text-xs link">{s.active ? "Deaktivieren" : "Aktivieren"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Panel title="Neue Leistung">
        <ServiceForm action={createService} submitLabel="Leistung anlegen" defaultVatRate={19} ku={klein} />
      </Panel>
    </main>
  );
}
