import type { Metadata } from "next";
import { BackLink, Panel } from "@/components/form";
import { requireOrganization } from "@/lib/session";
import { importEInvoice } from "../actions";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "E-Rechnung einlesen" };

export default async function ERechnungEinlesen() {
  await requireOrganization();
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <BackLink href="/ausgaben">Ausgaben</BackLink>
      <h1 className="page-title">E-Rechnung einlesen</h1>
      <p className="text-sm text-neutral-600">
        Seit 2025 müssen alle Unternehmen E-Rechnungen empfangen und lesen können, auch Kleinunternehmer. Lade hier eine XRechnung (XML) oder ein ZUGFeRD-PDF hoch.
        Die App zeigt den Inhalt lesbar an, übernimmt Lieferant, Nummer, Datum und Betrag als unbezahlte Ausgabe und bewahrt die Originaldatei als Beleg auf.
      </p>
      <Panel title="Datei hochladen"><ImportForm action={importEInvoice} /></Panel>
    </main>
  );
}
