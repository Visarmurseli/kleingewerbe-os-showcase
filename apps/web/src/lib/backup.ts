import { open, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

/** Dateien, wie sie der Backup-Dienst (deploy/local) und Backup-jetzt.cmd schreiben: kos-JJJJ-MM-TT_HHMM.dump */
const DUMP_NAME = /^kos-.+\.dump$/;
/** So lange darf die letzte Sicherung alt sein, bevor die Startseite warnt (Dienst sichert alle 24 Stunden). */
export const BACKUP_WARN_HOURS = 48;

export type BackupFile = { name: string; at: Date; bytes: number };
/** Grund der letzten fehlgeschlagenen Sicherung (backup-fehler.log, schreibt deploy/local/sicherung.sh, löscht sie nach einer guten). */
export type BackupError = { at: Date; text: string };
export type BackupStatus =
  /** BACKUP_DIR nicht gesetzt: Die App sieht die Sicherungen nicht (z. B. eigener Server mit Cronjob). */
  | { state: "unknown" }
  /** Ordner fehlt oder ist nicht lesbar */
  | { state: "unreadable" }
  /** Ordner da, aber noch keine Sicherung */
  | { state: "none" }
  /** Der letzte Versuch ist fehlgeschlagen; latest ist die neueste Datei im Ordner, falls es eine gibt */
  | { state: "failed"; error: BackupError; latest: BackupFile | null; count: number }
  /** ok: aktuell; stale: älter als BACKUP_WARN_HOURS; broken: letzte Datei ist leer oder keine Sicherung */
  | { state: "ok" | "stale" | "broken"; latest: BackupFile; count: number; totalBytes: number; ageHours: number };

/** Liest den Sicherungsordner, den Docker schreibgeschützt in den Web-Container einbindet. */
export async function backupStatus(now = new Date(), dir = process.env.BACKUP_DIR): Promise<BackupStatus> {
  if (!dir) return { state: "unknown" };
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => DUMP_NAME.test(n));
  } catch {
    return { state: "unreadable" };
  }
  // Eine Datei kann zwischen readdir und stat verschwinden (Aufräumen nach 30 Tagen)
  const files = (
    await Promise.all(names.map(async (name) => {
      try {
        const s = await stat(path.join(dir, name));
        return s.isFile() ? { name, at: s.mtime, bytes: s.size } : null;
      } catch {
        return null;
      }
    }))
  ).filter((f): f is BackupFile => f !== null);
  files.sort((a, b) => b.at.getTime() - a.at.getTime());
  const error = await readBackupError(dir);
  if (error) return { state: "failed", error, latest: files[0] ?? null, count: files.length };
  if (files.length === 0) return { state: "none" };

  const latest = files[0]!;
  const ageHours = Math.max(0, (now.getTime() - latest.at.getTime()) / 3_600_000);
  const valid = await looksLikeDump(path.join(dir, latest.name), latest.bytes);
  return {
    state: !valid ? "broken" : ageHours > BACKUP_WARN_HOURS ? "stale" : "ok",
    latest,
    count: files.length,
    totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
    ageHours,
  };
}

async function readBackupError(dir: string): Promise<BackupError | null> {
  const file = path.join(dir, "backup-fehler.log");
  try {
    const [s, text] = await Promise.all([stat(file), readFile(file, "utf8")]);
    return { at: s.mtime, text: text.trim().slice(0, 1000) };
  } catch {
    return null;
  }
}

/** pg_dump im Custom-Format beginnt mit „PGDMP“. Eine abgebrochene Sicherung ist leer oder winzig. */
async function looksLikeDump(file: string, bytes: number): Promise<boolean> {
  if (bytes < 1024) return false;
  try {
    const fh = await open(file, "r");
    try {
      const head = Buffer.alloc(5);
      await fh.read(head, 0, 5, 0);
      return head.toString("latin1") === "PGDMP";
    } finally {
      await fh.close();
    }
  } catch {
    return false;
  }
}

/** Stand der verschlüsselten Kopie außer Haus (Dienst "offsite" schreibt offsite-status.json in den Sicherungsordner). */
export type OffsiteStatus =
  | { state: "off" }
  | { state: "error"; error: string; checkedAt: Date }
  /** Dienst lief länger als 26 Stunden nicht (z. B. OFFSITE_DIR entfernt oder Docker aus) */
  | { state: "stopped"; checkedAt: Date }
  | { state: "waiting"; checkedAt: Date }
  | { state: "ok" | "stale"; latest: string; at: Date; bytes: number; count: number; checkedAt: Date };

export async function offsiteStatus(now = new Date(), dir = process.env.BACKUP_DIR, configured = Boolean(process.env.OFFSITE_DIR)): Promise<OffsiteStatus> {
  if (!dir || !configured) return { state: "off" };
  let raw: { checkedAt?: string; latest?: string | null; latestAt?: string | null; latestBytes?: number | null; count?: number; error?: string | null };
  try {
    raw = JSON.parse(await readFile(path.join(dir, "offsite-status.json"), "utf8"));
  } catch {
    // Eingerichtet, aber der Dienst hat noch nichts geschrieben
    return { state: "waiting", checkedAt: now };
  }
  const checkedAt = new Date(raw.checkedAt ?? 0);
  if (Number.isNaN(checkedAt.getTime())) return { state: "waiting", checkedAt: now };
  if (now.getTime() - checkedAt.getTime() > 26 * 3_600_000) return { state: "stopped", checkedAt };
  if (raw.error) return { state: "error", error: raw.error, checkedAt };
  if (!raw.latest || !raw.latestAt) return { state: "waiting", checkedAt };
  const at = new Date(raw.latestAt);
  return {
    state: now.getTime() - at.getTime() > BACKUP_WARN_HOURS * 3_600_000 ? "stale" : "ok",
    latest: raw.latest, at, bytes: raw.latestBytes ?? 0, count: raw.count ?? 1, checkedAt,
  };
}
