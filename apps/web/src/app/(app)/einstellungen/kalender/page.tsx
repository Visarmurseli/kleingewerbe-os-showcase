import type { Metadata } from "next";
import { headers } from "next/headers";
import { ConfirmButton } from "@/components/confirm-button";
import { Panel } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { onServer } from "@/lib/betrieb";
import { feedUrl, loadFeed, originFrom } from "@/lib/calendar-feed";
import { requireOrganization } from "@/lib/session";
import { ago, dateTime } from "@/lib/text";
import { createFeed, deleteFeed } from "./actions";
import { CopyField } from "./copy-field";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Kalender-Abo" };

export default async function CalendarSettings() {
  const { organization } = await requireOrganization();
  const feed = await loadFeed(organization.id);
  const origin = originFrom(await headers());
  const local = /\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin);
  const server = onServer();
  const url = feed ? feedUrl(origin, feed.token) : null;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="page-title">Kalender-Abo</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Deine Termine und Steuerfristen erscheinen im Kalender von Handy oder PC, ohne dass du sie zweimal einträgst. Der Kalender holt sie über einen geheimen Link ab und schaut etwa jede Stunde nach Änderungen.
          Eintragen und ändern geht weiter hier in der App.
        </p>
      </div>

      {!feed || !url ? (
        <Panel title="Abo-Link">
          <p className="mb-4 text-sm text-neutral-600">Noch kein Link angelegt.</p>
          <form action={createFeed}><SubmitButton variant="primary">Abo-Link erstellen</SubmitButton></form>
        </Panel>
      ) : (
        <>
          <Panel title="Abo-Link">
            <div className="space-y-4">
              {local && (
                <Callout tone="warning">
                  {server
                    ? <>Du bist gerade über <code>localhost</code> hier (SSH-Tunnel), deshalb zeigt der Link auf diesen PC. Öffne diese Seite über die Adresse im Internet, z. B. <code>https://kleingewerbe.duckdns.org</code>, dann steht hier der richtige Link.</>
                    : <>Der Link zeigt auf diesen PC und funktioniert nur hier, solange die App läuft. Ein Handy kommt an die App auf dem PC nicht heran.</>}
                </Callout>
              )}
              <CopyField label="Link zum Abonnieren" value={url} />
              <p className="text-sm text-neutral-600">
                {feed.lastFetchedAt
                  ? <>Zuletzt abgerufen {ago(feed.lastFetchedAt)} ({dateTime(feed.lastFetchedAt)}).</>
                  : "Noch von keinem Kalender abgerufen."}
              </p>
              <p className="text-xs text-muted">
                Wer den Link kennt, sieht deine Termine. Gib ihn nicht weiter. Wenn er in falsche Hände geraten ist, erzeuge einen neuen; der alte funktioniert dann nicht mehr.
              </p>
              <div className="flex flex-wrap gap-2">
                <ConfirmButton action={createFeed} label="Neuen Link erzeugen" question="Neuen Link erzeugen? Kalender mit dem alten Link bekommen dann keine Termine mehr." confirmLabel="Ja, neuer Link" />
                <ConfirmButton action={deleteFeed} label="Abo beenden" question="Abo beenden? Der Link funktioniert dann nicht mehr." confirmLabel="Ja, beenden" />
              </div>
            </div>
          </Panel>

          <Panel title="So richtest du es ein">
            <div className="space-y-4 text-sm text-neutral-700">
              <div>
                <h3 className="font-medium">iPhone</h3>
                <ol className="mt-1 list-decimal space-y-1 pl-5">
                  <li>Link oben kopieren (diese Seite dafür am iPhone öffnen).</li>
                  <li>Einstellungen → Apps → Kalender → Kalenderaccounts → Account hinzufügen → Andere → Kalenderabo hinzufügen.</li>
                  <li>Link einfügen, „Weiter“, dann „Sichern“.</li>
                </ol>
              </div>
              <div>
                <h3 className="font-medium">Android</h3>
                <p className="mt-1">
                  Google Kalender: am PC auf calendar.google.com links bei „Weitere Kalender“ auf „+“, dann „Per URL“ und den Link einfügen. Google schaut nur alle paar Stunden nach Änderungen. Schneller geht es mit der kostenlosen App <strong>ICSx⁵</strong>: Sie holt den Link direkt auf dem Handy ab und zeigt die Termine in jedem Kalender an.
                </p>
              </div>
              <div>
                <h3 className="font-medium">PC (Outlook, Thunderbird, Apple Kalender)</h3>
                <p className="mt-1">„Kalender aus dem Internet hinzufügen“ oder „Abonnement“ wählen und den Link einfügen.</p>
              </div>
              {!server && (
                <p className="text-xs text-muted">
                  Neue Termine kommen nur an, wenn die App läuft, also dein PC an ist. Sonst zeigt der Kalender den letzten Stand.
                </p>
              )}
            </div>
          </Panel>
        </>
      )}
    </main>
  );
}
