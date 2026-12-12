import { eq } from "@kos/db";
import { routeSettings } from "@kos/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { Panel } from "@/components/form";
import { db } from "@/lib/db";
import { ROUTE_ATTRIBUTION } from "@/lib/routing";
import { requireOrganization } from "@/lib/session";
import { deleteRouteKey, saveRouteKey } from "./actions";
import { RouteKeyForm } from "./route-form";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Strecke" };

export default async function RouteSettings() {
  const { organization } = await requireOrganization();
  const [s] = await db.select().from(routeSettings).where(eq(routeSettings.organizationId, organization.id));
  const configured = !!s?.apiKeyEnc;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="page-title">Strecke</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Bei einem <Link href="/einsaetze/neu" className="link">Einsatz</Link> mit Abholort und Zielort rechnet die App die Kilometer und die Fahrzeit aus und
          schlägt einen Preis vor, der zu deinen bisherigen Fahrten passt. Dafür fragt sie openrouteservice, einen kostenlosen Routendienst der HeiGIT in Heidelberg.
          Ohne Schlüssel zeigt sie dir stattdessen einen Link zur Strecke in Google Maps.
        </p>
      </div>

      <Panel title={configured ? "Eingerichtet" : "Noch nicht eingerichtet"}>
        <div className="space-y-2 text-sm text-neutral-700">
          {configured
            ? <p>Die App rechnet Strecken mit dem Schlüssel …{s.apiKeyHint}. An openrouteservice gehen nur die beiden Adressen, keine Kundennamen und keine Preise.</p>
            : <p>Ohne Schlüssel bleibt alles beim Alten: Du trägst die Kilometer selbst ein.</p>}
          {s?.lastError && <Callout tone="danger" role="alert">Letzter Fehler: {s.lastError}</Callout>}
        </div>
      </Panel>

      <RouteKeyForm action={saveRouteKey} keyHint={s?.apiKeyHint ?? null} />
      {configured && (
        <ConfirmButton action={deleteRouteKey} label="Schlüssel löschen" question="Schlüssel löschen? Die App rechnet dann keine Strecken mehr." confirmLabel="Ja, löschen" />
      )}

      <Panel title="So bekommst du einen Schlüssel">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-700">
          <li>Auf <a href="https://account.heigit.org" target="_blank" rel="noreferrer" className="link">account.heigit.org</a> ein kostenloses Konto anlegen und die E-Mail bestätigen.</li>
          <li>Im Dashboard einen Schlüssel (API Key) für den Standard-Tarif erzeugen.</li>
          <li>Den Schlüssel oben einfügen und speichern.</li>
        </ol>
        <p className="mt-2 text-xs text-muted">Der Standard-Tarif kostet nichts und hat ein Tageskontingent, das für einzelne Fahrten im Formular reicht. Die App merkt sich berechnete Strecken, bis sie neu startet.</p>
        <p className="mt-2 text-xs text-muted">{ROUTE_ATTRIBUTION}</p>
      </Panel>
    </main>
  );
}
