import type { Metadata } from "next";
import Link from "next/link";
import { requireOrganization } from "@/lib/session";
import { updateCompany } from "./actions";
import { CompanyForm } from "./company-form";
import { companyValues } from "./values";

export const metadata: Metadata = { title: "Firmendaten" };

export default async function Firma() {
  const { organization } = await requireOrganization();
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="page-title">Firmendaten</h1>
      <p className="mb-6 mt-1 text-sm text-neutral-600">Diese Angaben erscheinen im Kopf und in der Fußzeile deiner Rechnungen. Steuernummer und Bankverbindung stehen unter <Link href="/einstellungen/steuer" className="link">Steuer</Link> und <Link href="/einstellungen/bank" className="link">Bankverbindung</Link>.</p>
      <CompanyForm action={updateCompany.bind(null, "firma")} values={companyValues(organization)} part="firma" />
    </main>
  );
}
