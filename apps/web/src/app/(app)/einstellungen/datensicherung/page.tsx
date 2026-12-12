import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Callout } from "@/components/states";
import { BACKUP_WARN_HOURS, type BackupStatus, backupStatus, type OffsiteStatus, offsiteStatus } from "@/lib/backup";
import { onServer } from "@/lib/betrieb";
import { requireOrganization } from "@/lib/session";
import { ago, dateTime, fileSize, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Datensicherung" };

const TONE = { green: "success", amber: "warning", red: "danger", neutral: "neutral" } as const;

function StatusBox({ tone, title, children }: { tone: keyof typeof TONE; title: string; children?: ReactNode }) {
  return <Callout tone={TONE[tone]} role="status" title={title} className="mt-6">{children}</Callout>;
}

const NOW_CMD_PC = <><code>Backup-jetzt.cmd</code> im Ordner <code>deploy\local</code> doppelklicken</>;
const NOW_CMD_SERVER = <>am PC <code>Sicherung-vom-Server-holen.cmd</code> im Ordner <code>deploy\oracle</code> doppelklicken</>;

function Status({ s, server }: { s: BackupStatus; server: boolean }) {
  const NOW_CMD = server ? NOW_CMD_SERVER : NOW_CMD_PC;
  switch (s.state) {
    case "unknown":
      return (
        <StatusBox tone="neutral" title="Die App sieht deine Sicherungen hier nicht.">
          <p>Das ist so, wenn sie nicht über <code>Start.cmd</code> auf deinem Rechner läuft. Sichere die Datenbank dann selbst regelmäßig mit <code>pg_dump</code> (Anleitung in <code>docs/deployment.md</code>).</p>
        </StatusBox>
      );
    case "unreadable":
      return (
        <StatusBox tone="red" title="Der Sicherungsordner ist nicht erreichbar.">
          {server
            ? <p>Auf dem Server fehlt der Ordner <code>/opt/kleingewerbe-os/backups</code>. Am PC <code>Server-Update.cmd</code> erneut ausführen, das legt ihn wieder an.</p>
            : <p>Ist das Laufwerk angeschlossen, das in <code>deploy\local\.env</code> unter <code>BACKUP_DIR</code> steht (z. B. eine USB-Festplatte)? Danach <code>Start.cmd</code> erneut ausführen.</p>}
        </StatusBox>
      );
    case "none":
      return (
        <StatusBox tone="amber" title="Noch keine Sicherung vorhanden.">
          <p>Die erste entsteht automatisch kurz nach dem Start. Sofort sichern: {NOW_CMD}.</p>
        </StatusBox>
      );
    case "failed":
      return (
        <StatusBox tone="red" title={`Die letzte Sicherung ist fehlgeschlagen (${dateTime(s.error.at)}).`}>
          <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-xs">{s.error.text}</pre>
          <p className="mt-2">
            Der nächste Versuch folgt in einer Stunde. Nach dem Beheben sofort sichern: {NOW_CMD}.
            {s.latest && <> Neueste Datei im Ordner: {dateTime(s.latest.at)}, {fileSize(s.latest.bytes)}.</>}
          </p>
        </StatusBox>
      );
    case "broken":
      return (
        <StatusBox tone="red" title={`Die letzte Sicherung ist leer oder beschädigt (${fileSize(s.latest.bytes)}, ${dateTime(s.latest.at)}).`}>
          <p>Mögliche Ursachen: Das Laufwerk ist voll oder die Datenbank war nicht erreichbar. {NOW_CMD}; schlägt es fehl, zeigt die App hier den genauen Grund.</p>
        </StatusBox>
      );
    case "stale":
      return (
        <StatusBox tone="red" title={`Letzte Sicherung ${ago(s.latest.at)} (${dateTime(s.latest.at)}).`}>
          <p>
            Gesichert wird nur, solange die App läuft: beim Start und danach alle 24 Stunden.{" "}
            {server ? <>Am PC zeigt <code>Server-Update.cmd</code>, ob auf dem Server etwas klemmt.</> : <>Läuft Docker Desktop?</>} Sofort sichern: {NOW_CMD}.
          </p>
        </StatusBox>
      );
    case "ok":
      return (
        <StatusBox tone="green" title={`Letzte Sicherung ${ago(s.latest.at)} (${dateTime(s.latest.at)}), ${fileSize(s.latest.bytes)}.`}>
          <p>{plural(s.count, "Sicherung", "Sicherungen")} im Ordner, zusammen {fileSize(s.totalBytes)}.</p>
        </StatusBox>
      );
  }
}

const OFFSITE_DOC_PC = <>Anleitung in <code>docs/lokal-windows.md</code>, Abschnitt „Sicherung außer Haus“</>;
const OFFSITE_DOC_SERVER = <>Anleitung in <code>docs/oracle.md</code>, Abschnitt „Kopie außer Haus“</>;

function Offsite({ s, server }: { s: OffsiteStatus; server: boolean }) {
  switch (s.state) {
    case "off":
      return (
        <StatusBox tone="amber" title="Außer Haus: noch nicht eingerichtet.">
          {server
            ? <p>Fällt der Server aus oder wird das Konto gesperrt, sind auch die Sicherungen darauf weg. Lass den PC jeden Tag eine verschlüsselte Kopie in deinen OneDrive-Ordner holen. {OFFSITE_DOC_SERVER}.</p>
            : <p>Brennt der PC ab oder wird er gestohlen, sind auch die Sicherungen darauf weg. Lass jede Nacht eine verschlüsselte Kopie in deinen OneDrive- oder Google-Drive-Ordner legen. {OFFSITE_DOC_PC}.</p>}
        </StatusBox>
      );
    case "stopped":
      return (
        <StatusBox tone="red" title={`Außer Haus: seit ${ago(s.checkedAt)} keine Prüfung mehr.`}>
          {server
            ? <p>Der PC hat seitdem keine Kopie vom Server abgeholt. Ist er an? Steht die Aufgabe „Kleingewerbe OS Aussenkopie“ in der Windows-Aufgabenplanung? Sonst am PC <code>Aussenkopie-holen.cmd</code> im Ordner <code>deploy\oracle</code> ausführen.</p>
            : <p>Der Dienst für die Kopie außer Haus läuft nicht. Steht <code>OFFSITE_DIR</code> noch in <code>deploy\local\.env</code>? Dann <code>Start.cmd</code> erneut ausführen.</p>}
        </StatusBox>
      );
    case "error":
      return (
        <StatusBox tone="red" title="Außer Haus: Die letzte Kopie ist fehlgeschlagen.">
          <p>{s.error} ({dateTime(s.checkedAt)}). Ist der Cloud-Ordner erreichbar und genug Platz frei?</p>
        </StatusBox>
      );
    case "waiting":
      return server
        ? (
          <StatusBox tone="amber" title="Außer Haus: Der PC hat noch keine Kopie abgeholt.">
            <p>Am PC im Ordner <code>deploy\oracle</code> einmal <code>Aussenkopie-holen.cmd</code> ausführen. Das richtet auch die tägliche Abholung ein.</p>
          </StatusBox>
        )
        : <StatusBox tone="neutral" title="Außer Haus: eingerichtet, die erste Kopie folgt in Kürze." />;
    case "stale":
      return (
        <StatusBox tone="red" title={`Außer Haus: letzte Kopie ${ago(s.at)} (${dateTime(s.at)}).`}>
          <p>Es kommen keine neuen Kopien an. Läuft die tägliche Sicherung (oben)?</p>
        </StatusBox>
      );
    case "ok":
      return (
        <StatusBox tone="green" title={`Außer Haus: letzte verschlüsselte Kopie ${ago(s.at)} (${dateTime(s.at)}), ${fileSize(s.bytes)}.`}>
          {server
            ? <p>{plural(s.count, "Kopie", "Kopien")} im Cloud-Ordner auf dem PC. Der Server prüft jede Kopie nach dem Verschlüsseln, der PC vergleicht sie nach dem Abholen per Prüfsumme.</p>
            : <p>{plural(s.count, "Kopie", "Kopien")} im Cloud-Ordner. Jede Kopie wird nach dem Schreiben probeweise entschlüsselt und mit dem Original verglichen.</p>}
        </StatusBox>
      );
  }
}

const LIST = "list-decimal space-y-3 py-4 pl-9 pr-4 text-sm text-neutral-700";

function HowToPc() {
  return (
    <ol className={LIST}>
      <li>
        <strong>Automatisch:</strong> beim Start der App und danach alle 24 Stunden. Jede Sicherung wird vor dem Ablegen geprüft.
        Nach 30 Tagen werden alte Sicherungen gelöscht, die 7 neuesten bleiben immer.
        Ordner: <code>deploy\local\backups</code>, oder was in <code>deploy\local\.env</code> unter <code>BACKUP_DIR</code> steht.
        Die Startseite warnt, wenn {BACKUP_WARN_HOURS} Stunden lang keine neue Sicherung kam.
      </li>
      <li><strong>Sofort:</strong> {NOW_CMD_PC}, zum Beispiel vor einem Update oder nach dem Jahresabschluss.</li>
      <li>
        <strong>Außer Haus:</strong> Liegt die Sicherung auf derselben Festplatte, hilft sie bei einem Defekt, Brand oder Diebstahl nicht.
        Trage in <code>deploy\local\.env</code> unter <code>OFFSITE_DIR</code> einen Ordner in OneDrive oder Google Drive ein und führe <code>Start.cmd</code> aus.
        Die App legt dann von jeder neuen Sicherung eine verschlüsselte Kopie dorthin und behält die letzten 14. Den Schlüssel zeigt <code>Start.cmd</code> einmal an: Schreib ihn auf.
      </li>
      <li><strong>Die Datei <code>deploy\local\.env</code> mit sichern.</strong> Sie enthält das Datenbank-Passwort und den geheimen Schlüssel der App, mit dem unter anderem dein E-Mail-Passwort verschlüsselt ist.</li>
      <li><strong>Einmal im Jahr,</strong> etwa nach dem Jahresabschluss, eine Sicherung dauerhaft auf einer externen Festplatte aufheben. So bleibt ein Stand erhalten, auch wenn ein Fehler erst nach Monaten auffällt.</li>
      <li><strong>Wiederherstellen:</strong> Anleitung in <code>docs/lokal-windows.md</code>, Abschnitt „Sicherung wiederherstellen“.</li>
    </ol>
  );
}

function HowToServer() {
  return (
    <ol className={LIST}>
      <li>
        <strong>Automatisch auf dem Server:</strong> beim Start der App und danach alle 24 Stunden, jede Sicherung geprüft.
        Nach 30 Tagen werden alte gelöscht, die 7 neuesten bleiben immer. Ordner: <code>/opt/kleingewerbe-os/backups</code>.
        Vor jedem Update sichert der Server zusätzlich. Die Startseite warnt, wenn {BACKUP_WARN_HOURS} Stunden lang keine neue Sicherung kam.
      </li>
      <li>
        <strong>Außer Haus:</strong> Der Server verschlüsselt jede Sicherung mit deinem Sicherungsschlüssel (<code>BACKUP_PASSPHRASE</code>).
        Der PC holt die Kopien jeden Tag in deinen OneDrive-Ordner (Aufgabe „Kleingewerbe OS Aussenkopie“) und meldet hierher, was angekommen ist.
      </li>
      <li><strong>Sofort:</strong> {NOW_CMD_SERVER}, zum Beispiel vor dem Jahresabschluss. Die Datei landet unverschlüsselt in <code>deploy\oracle\sicherungen</code>.</li>
      <li><strong>Prüfung:</strong> Jeden Tag prüft der Server, ob die Sicherung frisch ist und die App antwortet, einmal im Monat spielt er die neueste Sicherung probeweise ein.</li>
      <li><strong>Die Schlüssel getrennt aufheben:</strong> <code>BETTER_AUTH_SECRET</code> und <code>BACKUP_PASSPHRASE</code> aus <code>deploy\local\.env</code> gehören in deinen Passwortmanager. Ohne den Sicherungsschlüssel lassen sich die Kopien in OneDrive nicht öffnen.</li>
      <li><strong>Einmal im Jahr</strong> eine Sicherung dauerhaft auf einer externen Festplatte aufheben.</li>
      <li><strong>Wiederherstellen:</strong> Anleitung in <code>docs/oracle.md</code>, Abschnitt „Sicherung wiederherstellen“.</li>
    </ol>
  );
}

export default async function Datensicherung() {
  await requireOrganization();
  const [status, offsite] = await Promise.all([backupStatus(), offsiteStatus()]);
  const server = onServer();
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="page-title">Datensicherung</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Rechnungen und Buchungen musst du 8 bis 10 Jahre aufbewahren. Fällt die Festplatte aus, ist ohne Sicherung alles weg.
        Jede Sicherung enthält alle Daten, auch hochgeladene Belege und Unterlagen.
      </p>
      <Status s={status} server={server} />
      {status.state !== "unknown" && <Offsite s={offsite} server={server} />}

      <section className="mt-8 card">
        <h2 className="border-b border-neutral-200 px-4 py-3 font-medium">So sicherst du richtig</h2>
        {server ? <HowToServer /> : <HowToPc />}
      </section>
    </main>
  );
}
