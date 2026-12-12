import { createHash } from "node:crypto";
import { files } from "@kos/db/schema";
import type { db } from "./db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

import { MAX_FILE_BYTES, MAX_FILE_MB } from "./upload-limits";

export { MAX_FILE_BYTES };
const ALLOWED: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/xml": "xml",
  "text/xml": "xml",
};

/** Zusätzlich im Unterlagen-Bereich: Office-Dokumente und Text. Werden nur zum Herunterladen ausgeliefert. */
const OFFICE: Record<string, string> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.oasis.opendocument.text": "odt",
  "application/vnd.oasis.opendocument.spreadsheet": "ods",
  "text/plain": "txt",
};
const BY_EXTENSION: Record<string, string> = Object.fromEntries(
  Object.entries({ ...ALLOWED, ...OFFICE }).filter(([m]) => m !== "text/xml").map(([m, ext]) => [ext, m]),
);
BY_EXTENSION.jpeg = "image/jpeg";

/** Dateityp aus der Endung, wenn der Browser keinen oder einen allgemeinen liefert. */
export function mimeOf(f: File): string {
  if (f.type && f.type !== "application/octet-stream") return f.type;
  const ext = f.name.toLowerCase().split(".").pop() ?? "";
  return BY_EXTENSION[ext] ?? "";
}

/** Diese Typen zeigt der Browser nie selbst an, sie werden heruntergeladen. */
export const isDownloadOnly = (mime: string) => !!OFFICE[mime];

/** Prüft eine hochgeladene Datei; liefert eine Fehlermeldung oder null. */
export function checkUpload(f: File | null, opts: { office?: boolean } = {}): string | null {
  if (!f || f.size === 0) return null;
  if (f.size > MAX_FILE_BYTES) return `„${f.name}“ ist größer als ${MAX_FILE_MB} MB.`;
  const type = mimeOf(f);
  if (ALLOWED[type] || (opts.office && OFFICE[type])) return null;
  return opts.office
    ? `„${f.name}“: Erlaubt sind PDF, Fotos, XML, Word, Excel, OpenOffice und Text.`
    : "Erlaubt sind PDF, XML und Fotos (JPG, PNG, WEBP, HEIC).";
}

/** Prüft ein Foto (JPG, PNG, WEBP, HEIC); liefert eine Fehlermeldung oder null. */
export function checkPhoto(f: File | null): string | null {
  if (!f || f.size === 0) return "Leere Datei.";
  if (f.size > MAX_FILE_BYTES) return `„${f.name}“ ist größer als ${MAX_FILE_MB} MB.`;
  return /^image\/(jpeg|png|webp|heic|heif)$/.test(mimeOf(f)) ? null : `„${f.name}“ ist kein Foto (erlaubt: JPG, PNG, WEBP, HEIC).`;
}

/** Speichert einen Beleg in der Datenbank (wird so vom täglichen Backup erfasst). */
export async function storeFile(
  tx: Tx, organizationId: string, f: File,
  link: { expenseId?: string; documentId?: string; recordId?: string; handoverId?: string; incomeId?: string },
  opts: { createdAt?: Date } = {},
) {
  const content = Buffer.from(await f.arrayBuffer());
  const mimeType = mimeOf(f) || "application/octet-stream";
  const [row] = await tx.insert(files).values({
    organizationId, name: f.name.slice(0, 200), mimeType, sizeBytes: content.length,
    sha256: createHash("sha256").update(content).digest("hex"), content, ...link,
    ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
  }).returning({ id: files.id });
  return row!.id;
}
