import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { companyValues } from "@/app/(app)/einstellungen/firma/values";
import { Steps } from "@/components/steps";
import { Card } from "@/components/ui";
import { findOrganization, requireSession } from "@/lib/session";
import { saveSetupStep } from "./actions";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "Einrichtung" };

const TITLES = ["Firma", "Steuer", "Bank"];

/** Einrichtung nach dem Registrieren in 3 Schritten (Konzept v3, E2). Alles Weitere sammelt die Einrichtungs-Zeile auf Start. */
export default async function Einrichtung({ searchParams }: { searchParams: Promise<{ schritt?: string }> }) {
  const s = await requireSession();
  const found = await findOrganization(s.user.id);
  const asked = Number((await searchParams).schritt);
  // Ohne Firma geht es nur mit Schritt 1; mit Firma ohne Schritt ist die Einrichtung schon erledigt.
  if (found && !asked) redirect("/");
  const step = (found && [1, 2, 3].includes(asked) ? asked : 1) as 1 | 2 | 3;
  const values = found ? companyValues(found.organization) : { name: s.user.name, taxMode: "kleinunternehmer" };

  return (
    <Card title="Deine Firma einrichten" wide>
      <div className="mt-4">
        <Steps titles={TITLES} current={step - 1} hrefs={found ? TITLES.map((_, i) => `/einrichtung?schritt=${i + 1}`) : undefined} />
      </div>
      <SetupForm step={step} action={saveSetupStep.bind(null, step)} values={values} />
    </Card>
  );
}
