import { and, eq, sql } from "@kos/db";
import { files, inboxItems, mailboxSettings } from "@kos/db/schema";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { createHash } from "node:crypto";
import { db } from "./db";
import { readEInvoice } from "./einvoice";
import { open } from "./secret-box";
import { MAX_FILE_BYTES } from "./upload-limits";

export type MailboxSettings = typeof mailboxSettings.$inferSelect;

/** Aus einer angehängten E-Rechnung gelesen (für Vorbelegung und Anzeige im Belegeingang). */
export type InboxEInvoice = {
  supplier: string | null;
  number: string | null;
  issueDate: string | null;
  grossCents: number | null;
  netCents: number | null;
  vatCents: number | null;
  vatRates: number[];
};

/** Abruf frühestens nach so vielen Minuten erneut von selbst (beim Öffnen von Übersicht oder Belegeingang). */
export const AUTO_FETCH_MINUTES = 10;
/** Höchstens so viele Mails je Abruf; der Rest kommt beim nächsten. */
const MAX_MESSAGES = 50;
/** Beim ersten Abruf so weit zurück. */
const FIRST_FETCH_DAYS = 30;
/** Kleinere Bilder sind fast immer Logos oder Signaturen. */
const MIN_IMAGE_BYTES = 15 * 1024;

const BY_EXT: Record<string, string> = { pdf: "application/pdf", xml: "application/xml", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" };
const ALLOWED = new Set(Object.values(BY_EXT).concat("text/xml"));

/** MIME-Typ eines Anhangs; manche Absender schicken PDFs als application/octet-stream. */
export function attachmentMime(contentType: string | undefined, filename: string | undefined): string | null {
  const ct = (contentType ?? "").toLowerCase().split(";")[0]!.trim();
  if (ALLOWED.has(ct)) return ct === "text/xml" ? "application/xml" : ct;
  const ext = (filename ?? "").toLowerCase().split(".").pop() ?? "";
  return BY_EXT[ext] ?? null;
}

/** Verständliche Fehlermeldung für die Einstellungen. */
export function mailboxError(e: unknown, folder: string): string {
  const err = e as { authenticationFailed?: boolean; code?: string; responseText?: string; message?: string; serverResponseCode?: string };
  if (err?.authenticationFailed) return "Anmeldung fehlgeschlagen: Benutzername oder Passwort stimmen nicht. Bei GMX und WEB.DE muss in den Einstellungen des Postfachs der Zugriff per IMAP erlaubt sein, bei Gmail brauchst du ein App-Passwort.";
  if (err?.code === "ENOTFOUND" || err?.code === "EAI_AGAIN") return "Der Server wurde nicht gefunden. Bitte die Serveradresse prüfen.";
  if (err?.code === "ECONNREFUSED" || err?.code === "ETIMEDOUT" || err?.code === "ECONNRESET") return "Keine Verbindung zum Server. Bitte Serveradresse und Port prüfen.";
  if (err?.serverResponseCode === "NONEXISTENT" || /mailbox|folder|exist/i.test(err?.responseText ?? "")) return `Den Ordner „${folder}“ gibt es in diesem Postfach nicht.`;
  return `Abruf fehlgeschlagen: ${err?.responseText || err?.message || "unbekannter Fehler"}`;
}

function client(s: Pick<MailboxSettings, "host" | "port" | "secure" | "username">, password: string) {
  return new ImapFlow({
    host: s.host, port: s.port, secure: s.secure, auth: { user: s.username, pass: password },
    logger: false, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000,
  });
}

/** Prüft Zugangsdaten und Ordner, bevor sie gespeichert werden. Gibt eine Fehlermeldung zurück oder null. */
export async function testMailbox(s: Pick<MailboxSettings, "host" | "port" | "secure" | "username" | "folder">, password: string): Promise<string | null> {
  const c = client(s, password);
  c.on("error", () => {});
  try {
    await c.connect();
    await c.mailboxOpen(s.folder, { readOnly: true });
    return null;
  } catch (e) {
    return mailboxError(e, s.folder);
  } finally {
    await c.logout().catch(() => {});
  }
}

async function readAttachments(source: Buffer) {
  const mail = await simpleParser(source, { skipHtmlToText: true, skipTextToHtml: true, skipImageLinks: true });
  const attachments = mail.attachments
    .map((a) => ({ a, mime: attachmentMime(a.contentType, a.filename) }))
    .filter(({ a, mime }) => mime && !a.related && a.size <= MAX_FILE_BYTES && !(mime.startsWith("image/") && a.size < MIN_IMAGE_BYTES))
    .map(({ a, mime }, i) => ({ name: (a.filename || `Anhang-${i + 1}`).slice(0, 200), mime: mime!, content: a.content }));
  const from = mail.from?.value[0];
  return { mail, from, attachments };
}

async function einvoiceOf(attachments: { mime: string; content: Buffer }[]): Promise<InboxEInvoice | null> {
  for (const f of attachments) {
    if (f.mime !== "application/pdf" && f.mime !== "application/xml") continue;
    const r = await readEInvoice(new Uint8Array(f.content), f.mime);
    if (!r || "error" in r) continue;
    const e = r.data;
    return {
      supplier: e.seller.name || null, number: e.number, issueDate: e.issueDate,
      grossCents: e.payableCents ?? e.grossCents, netCents: e.netCents, vatCents: e.vatCents,
      vatRates: [...new Set(e.vatBreakdown.filter((v) => v.vatCents > 0).map((v) => v.rate))],
    };
  }
  return null;
}

/**
 * Holt neue Mails mit Belegen aus dem Postfach in den Belegeingang. Läuft je Firma nur einmal gleichzeitig.
 * Gibt die Zahl neuer Einträge zurück oder eine Fehlermeldung.
 */
export async function fetchMailbox(organizationId: string): Promise<{ added: number } | { error: string } | null> {
  // Sperre: nur starten, wenn kein anderer Abruf läuft (oder einer seit über 10 Minuten hängt).
  const [s] = await db.update(mailboxSettings).set({ runningSince: new Date() })
    .where(and(eq(mailboxSettings.organizationId, organizationId), eq(mailboxSettings.enabled, true),
      sql`(${mailboxSettings.runningSince} is null or ${mailboxSettings.runningSince} < now() - interval '10 minutes')`))
    .returning();
  if (!s) return null;

  let lastUid = s.lastUid;
  let uidValidity = s.uidValidity;
  let added = 0;
  let error: string | null = null;
  const c = client(s, open(s.passwordEnc));
  c.on("error", () => {});
  try {
    await c.connect();
    const lock = await c.getMailboxLock(s.folder, { readOnly: true });
    try {
      const box = c.mailbox;
      const validity = box ? String(box.uidValidity) : null;
      if (validity !== uidValidity) { lastUid = null; uidValidity = validity; }
      const found = lastUid
        ? await c.search({ uid: `${lastUid + 1}:*` }, { uid: true })
        : await c.search({ since: new Date(Date.now() - FIRST_FETCH_DAYS * 86_400_000) }, { uid: true });
      // "n:*" liefert auch die letzte Mail, wenn n größer ist; deshalb noch einmal filtern.
      const uids = (found || []).filter((u) => !lastUid || u > lastUid).sort((a, b) => a - b).slice(0, MAX_MESSAGES);
      if (uids.length) {
        for await (const msg of c.fetch(uids.join(","), { uid: true, source: true, internalDate: true }, { uid: true })) {
          if (msg.source) added += await storeMessage(organizationId, msg.source, msg.internalDate ? new Date(msg.internalDate) : new Date(), `uid:${uidValidity}:${msg.uid}`);
          lastUid = Math.max(lastUid ?? 0, msg.uid);
        }
      }
    } finally {
      lock.release();
    }
  } catch (e) {
    error = mailboxError(e, s.folder);
  } finally {
    await c.logout().catch(() => {});
    await db.update(mailboxSettings).set({ lastUid, uidValidity, lastCheckedAt: new Date(), runningSince: null, lastError: error, updatedAt: new Date() })
      .where(eq(mailboxSettings.id, s.id));
  }
  return error ? { error } : { added };
}

/** Legt eine Mail mit Anhängen als Eintrag im Belegeingang an (doppelte Mails werden erkannt). */
async function storeMessage(organizationId: string, source: Buffer, receivedAt: Date, fallbackId: string): Promise<number> {
  const { mail, from, attachments } = await readAttachments(source);
  if (attachments.length === 0) return 0;
  const einvoice = await einvoiceOf(attachments);
  return db.transaction(async (tx) => {
    const [item] = await tx.insert(inboxItems).values({
      organizationId, messageId: (mail.messageId || fallbackId).slice(0, 500),
      fromName: from?.name?.slice(0, 200) || null, fromAddress: from?.address?.slice(0, 200) || null,
      subject: mail.subject?.slice(0, 500) || null, receivedAt: mail.date ?? receivedAt, einvoice,
    }).onConflictDoNothing().returning({ id: inboxItems.id });
    if (!item) return 0;
    for (const f of attachments) {
      await tx.insert(files).values({
        organizationId, name: f.name, mimeType: f.mime, sizeBytes: f.content.length,
        sha256: createHash("sha256").update(f.content).digest("hex"), content: f.content, inboxItemId: item.id,
      });
    }
    return 1;
  });
}

/** Ruft im Hintergrund ab, wenn das Postfach eingerichtet ist und der letzte Abruf länger her ist. */
export async function fetchMailboxIfDue(organizationId: string) {
  const [s] = await db.select({ lastCheckedAt: mailboxSettings.lastCheckedAt, enabled: mailboxSettings.enabled })
    .from(mailboxSettings).where(eq(mailboxSettings.organizationId, organizationId));
  if (!s?.enabled) return;
  if (s.lastCheckedAt && Date.now() - s.lastCheckedAt.getTime() < AUTO_FETCH_MINUTES * 60_000) return;
  await fetchMailbox(organizationId).catch(() => {});
}

/** Anzahl der Belege im Eingang, die noch zu erledigen sind. */
export async function inboxCount(organizationId: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(inboxItems)
    .where(and(eq(inboxItems.organizationId, organizationId), eq(inboxItems.status, "new")));
  return r?.n ?? 0;
}
