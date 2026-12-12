import type { Metadata } from "next";
import { requireOrganization } from "@/lib/session";
import { updateCompany } from "../firma/actions";
import { CompanyForm } from "../firma/company-form";
import { companyValues } from "../firma/values";

export const metadata: Metadata = { title: "Steuer" };

export default async function Steuer() {
  const { organization } = await requireOrganization();
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="page-title">Steuer</h1>
      <p className="mb-6 mt-1 text-sm text-neutral-600">Steuernummer und Umsatzsteuer stehen auf deinen Rechnungen. Tätigkeitsbeginn, Vorauszahlungen und Rücklage nutzt die App für Steuerkalender und Rücklage.</p>
      <CompanyForm action={updateCompany.bind(null, "steuer")} values={companyValues(organization)} part="steuer" />
    </main>
  );
}
