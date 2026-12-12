import type { Metadata } from "next";
import Link from "next/link";
import { requireOrganization } from "@/lib/session";
import { updateCompany } from "../firma/actions";
import { CompanyForm } from "../firma/company-form";
import { companyValues } from "../firma/values";

export const metadata: Metadata = { title: "Bankverbindung" };

export default async function Bank() {
  const { organization } = await requireOrganization();
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="page-title">Bankverbindung</h1>
      <p className="mb-6 mt-1 text-sm text-neutral-600">Steht auf jeder Rechnung, damit deine Kunden wissen, wohin sie zahlen. Kontoumsätze liest du unter <Link href="/buchhaltung/bank" className="link">Bank</Link> ein.</p>
      <CompanyForm action={updateCompany.bind(null, "bank")} values={companyValues(organization)} part="bank" />
    </main>
  );
}
