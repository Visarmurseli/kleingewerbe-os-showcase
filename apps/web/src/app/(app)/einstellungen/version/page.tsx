import type { Metadata } from "next";
import { Panel } from "@/components/form";
import { onServer } from "@/lib/betrieb";
import { requireOrganization } from "@/lib/session";
import { ago, dateTime } from "@/lib/text";
import { appVersion } from "@/lib/version";

export const metadata: Metadata = { title: "Version" };
export const dynamic = "force-dynamic";

export default async function VersionSettings() {
  await requireOrganization();
  const v = appVersion();
  const server = onServer();

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="page-title">Version und Update</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Neue Funktionen und Korrekturen kommen als Update {server ? "auf deinen Server" : "auf deinen PC"}. Deine Daten bleiben dabei erhalten.
        </p>
      </div>

      <Panel title="Installiert">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-neutral-600">Version</dt>
          <dd>
            {v.commit
              ? <><code>{v.commit}</code>{v.date && <> vom {dateTime(v.date)}</>}</>
              : <span className="text-neutral-600">unbekannt. <code>{server ? "Server-Update.cmd" : "Start.cmd"}</code> trägt sie beim nächsten Start ein.</span>}
          </dd>
          <dt className="text-neutral-600">Läuft seit</dt>
          <dd>{dateTime(v.startedAt)} ({ago(v.startedAt)})</dd>
        </dl>
      </Panel>

      <Panel title="Update einspielen">
        <ol className="list-decimal space-y-2 pl-5 text-sm text-neutral-700">
          {server
            ? <li>Am PC im Ordner <code>deploy\oracle</code> die Datei <code>Server-Update.cmd</code> doppelklicken.</li>
            : <li>Am PC im Ordner <code>deploy\local</code> die Datei <code>Update.cmd</code> doppelklicken.</li>}
          <li>
            Es zeigt, was neu ist, sichert vorher die Datenbank und startet die App neu. Das dauert ein paar Minuten, so lange ist die App nicht erreichbar, auch nicht vom Handy.
          </li>
          <li>Danach diese Seite neu laden. Hier steht dann die neue Version.</li>
        </ol>
        <p className="mt-4 text-xs text-muted">
          Klappt das Holen nicht, geht es wie bisher: in GitHub Desktop „Fetch origin“ und „Pull origin“, danach <code>{server ? "Server-Update.cmd" : "Start.cmd"}</code>.
        </p>
      </Panel>
    </main>
  );
}
