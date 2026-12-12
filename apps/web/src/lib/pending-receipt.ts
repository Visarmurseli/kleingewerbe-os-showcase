/*
 * Foto aus „Beleg fotografieren“ (Tab-Leiste): Die Kamera öffnet sofort im Erfassen-Sheet, das Bild wartet hier,
 * bis die Seite „Ausgabe erfassen“ es übernimmt. Lebt nur im Browser und nur bis zum nächsten Seitenwechsel innerhalb der App.
 */
let pending: File | null = null;

export function holdReceipt(file: File) {
  pending = file;
}

export function takeReceipt(): File | null {
  const f = pending;
  pending = null;
  return f;
}
