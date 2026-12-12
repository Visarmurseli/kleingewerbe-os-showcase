import { MAX_FILE_BYTES, MAX_FILE_MB, MAX_TOTAL_BYTES, MAX_TOTAL_MB } from "@/lib/upload-limits";

const mb = (b: number) => (b / 1024 / 1024).toFixed(1).replace(".", ",");

/**
 * Prüft die gewählten Dateien vor dem Absenden. Zu große Dateien würden sonst schon vom Server
 * abgewiesen, bevor die App eine verständliche Meldung zeigen kann. Gibt die Fehlermeldung zurück
 * und verhindert dann das Absenden.
 */
export function guardFiles(e: React.FormEvent<HTMLFormElement>, maxFileBytes = MAX_FILE_BYTES): string | null {
  const inputs = e.currentTarget.querySelectorAll<HTMLInputElement>('input[type="file"]');
  let total = 0;
  for (const input of inputs) {
    for (const f of input.files ?? []) {
      total += f.size;
      if (f.size > maxFileBytes) {
        e.preventDefault();
        const limit = maxFileBytes === MAX_FILE_BYTES ? MAX_FILE_MB : Math.round(maxFileBytes / 1024 / 1024);
        return `„${f.name}“ ist ${mb(f.size)} MB groß, erlaubt sind höchstens ${limit} MB. Tipp: Scans mit geringerer Auflösung oder als „PDF verkleinern“ speichern.`;
      }
    }
  }
  if (total > MAX_TOTAL_BYTES) {
    e.preventDefault();
    return `Zusammen sind die Dateien ${mb(total)} MB groß, erlaubt sind höchstens ${MAX_TOTAL_MB} MB auf einmal. Bitte in mehreren Schritten hochladen.`;
  }
  return null;
}
