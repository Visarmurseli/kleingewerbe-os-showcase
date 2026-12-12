import { eq } from "@kos/db";
import { mailboxSettings } from "@kos/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { Panel, SecondaryButton } from "@/components/form";
import { db } from "@/lib/db";
import { AUTO_FETCH_MINUTES } from "@/lib/mailbox";
import { requireOrganization } from "@/lib/session";
import { ago, dateTime } from "@/lib/text";
import { deleteMailbox, fetchNow, saveMailbox, setMailboxEnabled } from "./actions";
import { FetchNowButton, MailboxForm } from "./mailbox-form";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Belege-Postfach" };

export default async function MailboxSettingsPage() {
  const { organization } = await requireOrganization();
  const [s] = await db.select().from(mailboxSettings).where(eq(mailboxSettings.organizationId, organization.id));
  const values: Record<string, string> = s
    ? { host: s.host, port: String(s.port), secure: s.secure ? "tls" : "starttls", username: s.username, folder: s.folder }
    : { port: "993", secure: "tls", folder: "INBOX", username: organization.email ?? "" };

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="page-title">Belege-Postfach</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Rechnungen von Tankstelle, Telefonanbieter oder Online-Shops kommen meist per Mail. Die App holt Mails mit Anhang (PDF, E-Rechnung, Foto) aus einem Ordner deines Postfachs
          in den <Link href="/ausgaben/eingang" className="link">Belegeingang</Link>. Dort machst du mit einem Klick eine Ausgabe daraus. E-Rechnungen liest sie dabei genau aus.
        </p>
      </div>

      {s && (
        <Panel title="Stand">
          <div className="space-y-3 text-sm">
            {!s.enabled ? (
              <p className="text-neutral-600">Abruf ist ausgeschaltet.</p>
            ) : s.lastError ? (
              <Callout tone="danger" role="status">{s.lastError}</Callout>
            ) : (
              <p className="text-neutral-700">
                {s.lastCheckedAt ? <>Zuletzt abgerufen {ago(s.lastCheckedAt)} ({dateTime(s.lastCheckedAt)}).</> : "Noch nicht abgerufen."}{" "}
                Die App schaut von selbst nach, wenn du die Übersicht oder den Belegeingang öffnest und der letzte Abruf über {AUTO_FETCH_MINUTES} Minuten her ist.
              </p>
            )}
            <div className="flex flex-wrap items-start gap-2">
              {s.enabled && <FetchNowButton action={fetchNow} />}
              <form action={setMailboxEnabled.bind(null, !s.enabled)}><SecondaryButton>{s.enabled ? "Abruf ausschalten" : "Abruf einschalten"}</SecondaryButton></form>
              <ConfirmButton action={deleteMailbox} label="Zugang löschen" question="Zugang zum Belege-Postfach löschen? Der Belegeingang bleibt erhalten." confirmLabel="Ja, löschen" />
            </div>
          </div>
        </Panel>
      )}

      <MailboxForm action={saveMailbox} values={values} hasPassword={!!s} />

      <Panel title="Tipp: eigener Ordner für Belege">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-700">
          <li>Leg in deinem Postfach einen Ordner „Belege“ an.</li>
          <li>Verschieb Rechnungsmails dorthin, oder richte einen Filter ein, der Mails bestimmter Absender (Tankstelle, Telefonanbieter, Bahn) automatisch dort einsortiert.</li>
          <li>Trag oben als Ordner „Belege“ ein. Dann landen nur echte Belege im Belegeingang, keine Newsletter mit Anhang.</li>
        </ol>
      </Panel>
    </main>
  );
}
