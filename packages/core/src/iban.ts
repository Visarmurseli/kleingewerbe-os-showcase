/** Entfernt Leerzeichen und macht Großbuchstaben: "de89 3704…" → "DE893704…". */
export function normalizeIban(v: string): string {
  return v.replace(/\s+/g, "").toUpperCase();
}

/** Prüft eine IBAN per Prüfziffer (ISO 13616, Modulo 97). */
export function isValidIban(v: string): boolean {
  const iban = normalizeIban(v);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith("DE") && iban.length !== 22) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of rearranged) {
    const n = ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

/** Gruppiert eine IBAN in Viererblöcke für die Anzeige. */
export function formatIban(v: string): string {
  return normalizeIban(v).replace(/(.{4})/g, "$1 ").trim();
}
