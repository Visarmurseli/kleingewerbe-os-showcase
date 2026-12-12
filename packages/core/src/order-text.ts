import { amountsIn, datesIn } from "./receipt-text";

/**
 * Liest einen Überführungs- oder Kurierauftrag aus dem Text einer E-Mail oder eines PDFs:
 * Abholort, Zielort, Termin, Kennzeichen, Fahrzeug, Auftragsnummer, Preis und Kunde.
 * Feste Regeln ohne KI; was unsicher ist, bleibt leer.
 */
export type OrderText = {
  fromLocation?: string;
  toLocation?: string;
  /** JJJJ-MM-TT */
  date?: string;
  /** HH:MM */
  time?: string;
  licensePlate?: string;
  vehicle?: string;
  vin?: string;
  orderNumber?: string;
  priceCents?: number;
  kilometers?: number;
  customerId?: string;
};

export type OrderCustomer = { id: string; name: string; email?: string | null };

const FROM = /^(abhol(ort|adresse|ung|ungsort|stelle)?|übernahme(ort)?|startort|start|abfahrt(sort)?|pick-?up|ladestelle|beladestelle|von)\b/i;
const TO = /^(ziel(ort|adresse)?|lieferadresse|liefer(ort|ung)|anlieferung|zustell(ort|adresse|ung)|bestimmungsort|übergabe(ort)?|auslieferung|ablieferung|empfänger|entladestelle|abgabe(ort)?|drop-?off|rückgabe(ort)?|nach)\b/i;
const MAIL_HEADER = /^(von|from|an|to|cc|gesendet|sent|betreff|subject|datum|date)\s*:.*(@|\d{1,2}:\d{2})/i;
const POSTCODE = /\b\d{5}\s+\p{L}/u;
const KEY_LINE = /^[\p{L}\s./-]{2,40}:/u;

function clean(s: string) {
  return s.replace(/^[\s:–-]+/, "").replace(/\s+/g, " ").trim();
}

/** Datum, Uhrzeit und Füllwörter vor der eigentlichen Adresse („am 08.12.2026 ab 8 Uhr bei …“). */
function stripLead(s: string) {
  let t = s.replace(/\d{1,2}\.\d{1,2}\.(\d{2,4})?/g, " ").replace(/\d{1,2}[:.]\d{2}(\s*uhr)?|\d{1,2}\s*uhr/gi, " ");
  for (let i = 0; i < 5; i++) t = t.replace(/^[\s,:–-]*(am|ab|um|bei|in|im|vom|zum|von|nach|der|die|das|den|ca\.?)\b/i, "");
  return clean(t);
}

/** Adresse nach einem Stichwort: Rest der Zeile, bei Bedarf weiter bis zur Zeile mit Postleitzahl. */
function addressAfter(lines: string[], i: number, keyword: string): string | undefined {
  const line = lines[i]!;
  // Mit Doppelpunkt („Abholadresse:“) gilt alles danach, sonst alles nach dem Stichwort
  const label = /^[\p{L}\s./()-]{0,40}:/u.exec(line)?.[0] ?? keyword;
  const first = stripLead(line.slice(label.length));
  const parts = first ? [first] : [];
  if (!POSTCODE.test(first)) {
    for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
      const l = lines[j]!;
      if (FROM.test(l) || TO.test(l) || (KEY_LINE.test(l) && !POSTCODE.test(l))) break;
      parts.push(clean(l));
      if (POSTCODE.test(l)) break;
    }
  }
  const text = parts.filter(Boolean).join(", ").slice(0, 200);
  return /\p{L}{3}/u.test(text) ? text : undefined;
}

function locations(lines: string[]): Pick<OrderText, "fromLocation" | "toLocation"> {
  const out: Pick<OrderText, "fromLocation" | "toLocation"> = {};
  lines.forEach((line, i) => {
    if (MAIL_HEADER.test(line)) return;
    const isFrom = FROM.exec(line);
    const isTo = TO.exec(line);
    // „Von“/„Nach“ allein nur mit Doppelpunkt (sonst ist es Fließtext wie „von 8 bis 10 Uhr“)
    const bare = (m: RegExpExecArray | null) => m && /^(von|nach)$/i.test(m[0]) && !/^(von|nach)\s*:/i.test(line);
    if (isFrom && !bare(isFrom) && !out.fromLocation) {
      const a = addressAfter(lines, i, isFrom[0]);
      if (a) out.fromLocation = a;
    } else if (isTo && !bare(isTo) && !out.toLocation) {
      const a = addressAfter(lines, i, isTo[0]);
      if (a) out.toLocation = a;
    }
  });
  // Ohne Stichworte: „Stuttgart → München“ oder „von Stuttgart nach München“
  if (!out.fromLocation && !out.toLocation) {
    for (const l of lines) {
      const place = "[\\p{Lu}][\\p{L}.-]*(?:\\s+[\\p{Lu}][\\p{L}.-]*)*(?:\\s+(?:am|an der|im)\\s+[\\p{Lu}][\\p{L}.-]*)?";
      const m = new RegExp(`(?:^|\\bvon\\s+)(${place})\\s*(?:→|->|–>|\\bnach\\b)\\s*(${place})`, "u").exec(l);
      if (m && !MAIL_HEADER.test(l)) {
        out.fromLocation = m[1]!.trim();
        out.toLocation = m[2]!.trim();
        break;
      }
    }
  }
  return out;
}

const DATE_PICKUP = /abhol|übernahme|überführung|termin|start|abfahrt|pick-?up|ladetermin|einsatz|am\b/i;
const DATE_IGNORE = /^(gesendet|sent|date|datum)\s*:|erstzulassung|\bez\b|geburt|tüv|hu\b|gültig|zahlbar|fällig/i;

function dateAndTime(lines: string[], today: string): Pick<OrderText, "date" | "time"> {
  const earliest = shift(today, -7);
  const candidates: { score: number; iso: string; line: string; next?: string }[] = [];
  lines.forEach((line, i) => {
    if (DATE_IGNORE.test(line)) return;
    for (const iso of [...datesIn(line), ...withoutYear(line, today)]) {
      if (iso >= earliest) candidates.push({ score: DATE_PICKUP.test(line) ? 2 : 1, iso, line, next: lines[i + 1] });
    }
  });
  if (!candidates.length) return {};
  const best = Math.max(...candidates.map((c) => c.score));
  const c = candidates.find((x) => x.score === best)!;
  const time = timeIn(c.line) ?? (c.next && !datesIn(c.next).length ? timeIn(c.next) : undefined);
  return { date: c.iso, ...(time ? { time } : {}) };
}

/** „am 9.12.“ ohne Jahr: dieses Jahr, oder nächstes, wenn das Datum schon vorbei ist. */
function withoutYear(line: string, today: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(?!\d)/g)) {
    const y = Number(today.slice(0, 4));
    for (const year of [y, y + 1]) {
      const d = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[1])));
      const iso = d.toISOString().slice(0, 10);
      if (d.getUTCDate() !== Number(m[1])) break;
      if (iso >= shift(today, -7)) { out.push(iso); break; }
    }
  }
  return out;
}

function timeIn(line: string): string | undefined {
  const m = /(?<![\d.:])(\d{1,2})[:.](\d{2})(?:\s*uhr)?(?![\d.])/i.exec(line.replace(/\d{1,2}\.\d{1,2}\.\d{2,4}/g, " ")) ?? /(?<![\d.:])(\d{1,2})\s*uhr\b/i.exec(line);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : undefined;
}

function shift(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const PLATE = /(?<![\p{L}\d])([A-ZÄÖÜ]{1,3})[-\s]([A-Z]{1,2})[-\s]?(\d{1,4})([EH])?(?![\p{L}\d])/gu;
const PLATE_LINE = /kennzeichen|kennz\.|amtl\.|\bkfz\b/i;

function licensePlate(lines: string[]): string | undefined {
  const fmt = (m: RegExpExecArray) => `${m[1]}-${m[2]} ${m[3]}${m[4] ?? ""}`;
  for (const l of lines) {
    if (!PLATE_LINE.test(l)) continue;
    PLATE.lastIndex = 0;
    const m = PLATE.exec(l.replace(/^[^:]*:/, " "));
    if (m) return fmt(m);
  }
  // Ohne Stichwort nur in der Schreibweise mit Bindestrich („S-XY 123“, nicht „BMW X3“ oder „VW ID 3“)
  // und nur, wenn genau ein Kennzeichen im Text steht
  const all = new Set<string>();
  const strict = /(?<![\p{L}\d])([A-ZÄÖÜ]{1,3})-([A-Z]{1,2})[-\s]?(\d{1,4})([EH])?(?![\p{L}\d])/gu;
  for (const l of lines) {
    if (MAIL_HEADER.test(l)) continue;
    strict.lastIndex = 0;
    for (let m = strict.exec(l); m; m = strict.exec(l)) all.add(fmt(m));
  }
  return all.size === 1 ? [...all][0] : undefined;
}

function valueAfter(lines: string[], label: RegExp): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    const m = label.exec(lines[i]!);
    if (!m) continue;
    const rest = clean(lines[i]!.slice(m.index + m[0].length).replace(/^[^:]{0,15}:/, "")) || clean(lines[i + 1] ?? "");
    if (rest) return rest;
  }
  return undefined;
}

const VEHICLE = /\b(fahrzeug(typ|modell)?|marke\s*\/\s*modell|marke\s*\/\s*typ|modell|fzg\.?)\b/i;
const ORDER_NO = /\b(auftrags?-?\s?(nr|nummer|no)\.?|auftrag\s+(nr|nummer)\.?|auftragsnr\.?|order[-\s]?(id|nr|no|number)\.?|bestell(nummer|-?nr)\.?|vorgangs(nummer|-?nr)\.?|referenz(nummer)?|ref\.?-?\s?nr\.?|tour(nummer|-?nr)\.?)/i;
const PRICE = /\b(preis|vergütung|honorar|pauschale|festpreis|fahrpreis|entgelt|gesamtbetrag|betrag)\b/i;
const GENERIC_DOMAINS = /^(gmail|googlemail|gmx|web|outlook|hotmail|live|t-online|icloud|me|yahoo|aol|freenet|posteo|mailbox|proton|protonmail|arcor|1und1|online)\./i;

/** Kunde, der im Text vorkommt: an der E-Mail-Adresse, an der Firmendomain oder am Namen. */
export function matchCustomer(text: string, customers: OrderCustomer[]): string | undefined {
  const lower = text.toLowerCase();
  const byMail = customers.find((c) => c.email && lower.includes(c.email.toLowerCase()));
  if (byMail) return byMail.id;
  const byDomain = customers.find((c) => {
    const domain = c.email?.toLowerCase().split("@")[1];
    return domain && !GENERIC_DOMAINS.test(domain) && lower.includes(`@${domain}`);
  });
  if (byDomain) return byDomain.id;
  const byName = customers
    .filter((c) => c.name.trim().length >= 4)
    .sort((a, b) => b.name.length - a.name.length)
    .find((c) => lower.includes(c.name.trim().toLowerCase()));
  return byName?.id;
}

export function parseOrderText(text: string, opts: { today: string; customers?: OrderCustomer[] }): OrderText {
  const lines = text
    .replace(/ /g, " ")
    .split(/\r?\n/)
    .map((l) => l.replace(/^[>\s]+/, "").replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
  const out: OrderText = { ...locations(lines), ...dateAndTime(lines, opts.today) };
  const plate = licensePlate(lines);
  if (plate) out.licensePlate = plate;
  const vehicle = valueAfter(lines, VEHICLE);
  if (vehicle && !/^\d+$/.test(vehicle)) out.vehicle = vehicle.replace(PLATE, "").replace(/[,;]\s*$/, "").trim().slice(0, 80) || undefined;
  if (!out.vehicle) delete out.vehicle;
  const vin = /\b(?=[A-HJ-NPR-Z0-9]{17}\b)(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-HJ-NPR-Z0-9]{17}\b/.exec(text)?.[0];
  if (vin) out.vin = vin;
  const no = valueAfter(lines, ORDER_NO)?.split(/\s/)[0]?.replace(/[.,;]$/, "");
  if (no && /\d/.test(no)) out.orderNumber = no.slice(0, 40);
  for (const l of lines) {
    if (!PRICE.test(l) || /mwst|ust|steuer|netto\b/i.test(l) && !/inkl|brutto/i.test(l)) continue;
    const a = amountsIn(l).filter((c) => c > 0).at(-1);
    if (a != null) { out.priceCents = a; break; }
  }
  for (const l of lines) {
    const m = /(?<![\d,.])(\d{1,4}(?:[.,]\d)?)\s?km\b/i.exec(l);
    if (m && /entfernung|strecke|distanz|fahrstrecke|ca\.|circa|etwa|route|km\s*$/i.test(l) && !/km-?stand|tacho|laufleistung/i.test(l)) {
      out.kilometers = Number(m[1]!.replace(",", "."));
      break;
    }
  }
  const c = matchCustomer(text, opts.customers ?? []);
  if (c) out.customerId = c;
  return out;
}
