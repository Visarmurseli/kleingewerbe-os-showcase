/**
 * Liest Betrag, Datum, Belegnummer, Steuersatz und Händler aus dem Text eines Belegs
 * (Text eines PDFs oder Ergebnis der Texterkennung eines Fotos). Feste Regeln, keine KI:
 * Was unsicher ist, bleibt leer, damit nichts Falsches übernommen wird.
 */

export type ReceiptText = {
  grossCents?: number;
  /** Belegdatum als JJJJ-MM-TT */
  date?: string;
  number?: string;
  /** Nur wenn genau ein Steuersatz vorkommt; 0 bei Kleinunternehmer-Hinweis */
  vatRate?: 0 | 7 | 19;
  supplier?: string;
  /** Woher der Händler stammt: aus deinen bisherigen Ausgaben, einer bekannten Marke oder geraten (erste Zeile, Firmenzusatz). */
  supplierFrom?: "known" | "brand" | "guess";
  /** true: schon bezahlt (Kassenbon, Karte, bar); false: noch zu überweisen; fehlt: unklar */
  paid?: boolean;
};

const MONTHS: Record<string, number> = {
  januar: 1, jan: 1, january: 1, februar: 2, feb: 2, february: 2, märz: 3, maerz: 3, mär: 3, mrz: 3, march: 3, mar: 3,
  april: 4, apr: 4, mai: 5, may: 5, juni: 6, jun: 6, june: 6, juli: 7, jul: 7, july: 7, august: 8, aug: 8,
  september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, october: 10, oct: 10, november: 11, nov: 11,
  dezember: 12, dez: 12, december: 12, dec: 12,
};
const MONTH_NAMES = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

const DATE_PATTERNS: { re: RegExp; parts: (m: RegExpExecArray) => [number, number, number] }[] = [
  { re: /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g, parts: (m) => [+m[1]!, +m[2]!, +m[3]!] },
  { re: /(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})(?![\d])/g, parts: (m) => [year(m[3]!), +m[2]!, +m[1]!] },
  { re: /(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/g, parts: (m) => [+m[3]!, +m[2]!, +m[1]!] },
  { re: new RegExp(`(?<!\\d)(\\d{1,2})\\.?\\s+(${MONTH_NAMES})\\.?\\s+(\\d{4})`, "gi"), parts: (m) => [+m[3]!, MONTHS[m[2]!.toLowerCase()]!, +m[1]!] },
  { re: new RegExp(`\\b(${MONTH_NAMES})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})`, "gi"), parts: (m) => [+m[3]!, MONTHS[m[1]!.toLowerCase()]!, +m[2]!] },
];
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

function validDate(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return dt.toISOString().slice(0, 10);
}

/** Alle Datumsangaben einer Zeile (JJJJ-MM-TT). */
export function datesIn(line: string): string[] {
  const found: { at: number; iso: string }[] = [];
  for (const { re, parts } of DATE_PATTERNS) {
    re.lastIndex = 0;
    for (let m = re.exec(line); m; m = re.exec(line)) {
      const iso = validDate(...parts(m));
      if (iso) found.push({ at: m.index, iso });
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.iso);
}

/** Entfernt alles, was wie ein Betrag aussieht, aber keiner ist: Datum, Uhrzeit, Prozent, Literpreise. */
function stripNonAmounts(line: string): string {
  let s = line;
  for (const { re } of DATE_PATTERNS) s = s.replace(new RegExp(re.source, re.flags), " ");
  return s
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, " ")
    .replace(/\d+(?:[.,]\d+)?\s?%/g, " ")
    .replace(/\d+[.,]\d{3}\s?(€|eur)?\s?\/\s?(l|kg|kwh|stk|km)\b/gi, " ");
}

/** Beträge einer Zeile in Cent, z. B. „1.234,56“, „23,45 €“, „EUR 9.99“. */
export function amountsIn(line: string): number[] {
  const s = stripNonAmounts(line);
  const out: number[] = [];
  const re = /(?<![\d.,])(-\s?)?(\d{1,3}(?:[.\s]\d{3})+|\d{1,7})[,.](\d{2})(?![\d])(?![.,]\d)/g;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const euros = Number(m[2]!.replace(/[.\s]/g, ""));
    const cents = euros * 100 + Number(m[3]);
    out.push(m[1] ? -cents : cents);
  }
  return out;
}

const TOTAL_STRONG = /gesamtbetrag|rechnungsbetrag|endbetrag|zahlbetrag|zahlungsbetrag|zu\s?zahlen|summe\s+brutto|bruttobetrag|gesamtsumme|gesamtpreis|grand\s+total|amount\s+(due|paid)|\btotal\b|summe\s+eur|eur\s+summe/i;
const TOTAL_MEDIUM = /\bsumme\b|\bgesamt\b|\bbrutto\b|\bbetrag\b|\bsum\b/i;
const PAID = /ec-?karte|kartenzahlung|girocard|\bvisa\b|mastercard|maestro|kreditkarte|paypal|apple\s?pay|google\s?pay|bezahlt/i;
const NEVER_TOTAL = /netto|zwischensumme|r[üu]ckgeld|zur[üu]ck|gegeben|wechselgeld|trinkgeld|ersparnis|gespart|rabatt|skonto|pfand|guthaben|bonus|punkte|anzahlung|bereits\s+bezahlt|subtotal/i;
const TAX_LINE = /mwst|ust\b|ust\.|umsatzsteuer|steuer|\bvat\b|\btax\b/i;
const TAX_BUT_TOTAL = /inkl|incl|brutto|gesamtbetrag|rechnungsbetrag|zu\s?zahlen|endbetrag|total/i;

function total(lines: string[]): number | undefined {
  const candidates: { score: number; cents: number }[] = [];
  lines.forEach((line, i) => {
    if (NEVER_TOTAL.test(line) && !TOTAL_STRONG.test(line)) return;
    if (TAX_LINE.test(line) && !TAX_BUT_TOTAL.test(line)) return;
    const score = TOTAL_STRONG.test(line) ? 3 : TOTAL_MEDIUM.test(line) ? 2 : PAID.test(line) ? 1 : 0;
    if (!score) return;
    let amounts = amountsIn(line).filter((c) => c > 0);
    // Tabellen in PDFs: Der Betrag steht oft in der nächsten Zeile.
    const next = lines[i + 1];
    if (!amounts.length && next && !TOTAL_STRONG.test(next) && !TOTAL_MEDIUM.test(next) && !NEVER_TOTAL.test(next) && !TAX_LINE.test(next)) {
      amounts = amountsIn(next).filter((c) => c > 0);
    }
    // Mehrere Beträge in einer Zeile (z. B. „Summe 3 Artikel 23,45“ oder Netto/Steuer/Brutto): der letzte ist meist der Endbetrag.
    const last = amounts.at(-1);
    if (last != null) candidates.push({ score, cents: last });
  });
  if (candidates.length) {
    const best = Math.max(...candidates.map((c) => c.score));
    return Math.max(...candidates.filter((c) => c.score === best).map((c) => c.cents));
  }
  // Ohne Stichwort: ein einziger Betrag im ganzen Beleg ist sicher genug, mehrere nicht.
  const all = lines.filter((l) => !NEVER_TOTAL.test(l)).flatMap((l) => amountsIn(l)).filter((c) => c > 0);
  return new Set(all).size === 1 ? all[0] : undefined;
}

const DATE_GOOD = /rechnungsdatum|belegdatum|ausstellungsdatum|rechnungs-datum|invoice\s+date|date\s+of\s+issue|date\s+issued|\bdatum\b|\bdate\b/i;
const DATE_OK = /lieferdatum|leistungsdatum|leistungszeitraum|kaufdatum|bestelldatum|buchungsdatum/i;
const DATE_BAD = /f[äa]llig|zahlbar|\bdue\b|bis\s+zum|g[üu]ltig|geburt|kunde\s+seit|valuta|ablauf|erstellt\s+am\s+\d|mindesthaltbar/i;

function receiptDate(lines: string[], today: string): string | undefined {
  const candidates: { score: number; iso: string; at: number }[] = [];
  lines.forEach((line, i) => {
    if (DATE_BAD.test(line)) return;
    const score = DATE_GOOD.test(line) && !DATE_OK.test(line) ? 3 : DATE_OK.test(line) ? 2 : 1;
    let dates = datesIn(line);
    const next = lines[i + 1];
    if (!dates.length && score > 1 && next && !DATE_BAD.test(next)) dates = datesIn(next);
    for (const iso of dates) if (iso <= today) candidates.push({ score, iso, at: i });
  });
  if (!candidates.length) return undefined;
  const best = Math.max(...candidates.map((c) => c.score));
  return candidates.filter((c) => c.score === best).sort((a, b) => a.at - b.at)[0]!.iso;
}

const NUMBER_LABEL = /(rechnungs?\s?-?\s?(?:nr|nummer|no)\.?|rechnung\s+(?:nr|nummer)\.?|invoice\s*(?:no\.?|number|#)|beleg\s?-?\s?(?:nr|nummer)\.?|bon\s?-?\s?(?:nr|nummer)\.?|quittungs?\s?-?\s?(?:nr|nummer)\.?|receipt\s*(?:no\.?|number|#)|transaktions?\s?-?\s?(?:nr|nummer)\.?)\s*[:#.]?\s*/i;

function receiptNumber(lines: string[]): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    const m = NUMBER_LABEL.exec(lines[i]!);
    if (!m) continue;
    const rest = lines[i]!.slice(m.index + m[0].length).trim() || lines[i + 1]?.trim() || "";
    const token = /^([A-Z0-9][A-Z0-9\-/._]{0,39})/i.exec(rest)?.[1]?.replace(/[._-]+$/, "");
    if (token && /\d/.test(token)) return token;
  }
  return undefined;
}

function vatRate(text: string): 0 | 7 | 19 | undefined {
  if (/§\s?19\s?(abs\.?\s?1\s?)?ustg|kleinunternehmer|umsatzsteuerbefreit|ohne\s+(ausweis\s+der\s+)?(umsatzsteuer|mwst)|keine\s+umsatzsteuer/i.test(text)) return 0;
  const rates = new Set<number>();
  for (const m of text.matchAll(/(?<![\d,.])(19|7)(?:[.,]0{1,2})?\s?%/g)) rates.add(Number(m[1]));
  return rates.size === 1 ? ([...rates][0] as 7 | 19) : undefined;
}

/** Bekannte Marken, die auf Belegen oft anders geschrieben stehen als im Alltag. */
const BRANDS: [RegExp, string][] = [
  [/\baral\b/i, "Aral"], [/\bshell\b/i, "Shell"], [/\besso\b/i, "Esso"], [/\bjet\b/i, "JET"], [/totalenergies|\btotal\s+tankstelle/i, "TotalEnergies"],
  [/\bagip\b|\beni\s+(station|tankstelle)/i, "Eni"], [/\bomv\b/i, "OMV"], [/\bavia\b/i, "Avia"], [/\bstar\s+tankstelle|\borlen\b/i, "Star"],
  [/deutsche\s+bahn|db\s+fernverkehr|db\s+regio|db\s+vertrieb|bahn\.de/i, "Deutsche Bahn"], [/flixbus|flixtrain|flix\s?se/i, "FlixBus"],
  [/\btelekom\b/i, "Telekom"], [/\bvodafone\b/i, "Vodafone"], [/telef[oó]nica|\bo2\b/i, "O2"], [/\b1&1\b|1und1/i, "1&1"],
  [/amazon/i, "Amazon"], [/\bikea\b/i, "IKEA"], [/media\s?markt/i, "MediaMarkt"], [/\bsaturn\b/i, "Saturn"], [/deutsche\s+post/i, "Deutsche Post"],
  [/\bdhl\b/i, "DHL"], [/\brossmann\b/i, "Rossmann"], [/\bdm-drogerie|\bdm\s+drogerie/i, "dm"], [/\blidl\b/i, "Lidl"], [/\baldi\b/i, "Aldi"],
  [/\brewe\b/i, "REWE"], [/\bedeka\b/i, "EDEKA"], [/\bkaufland\b/i, "Kaufland"], [/\bpenny\b/i, "Penny"], [/\bhornbach\b/i, "Hornbach"],
  [/\bobi\b/i, "OBI"], [/\bbauhaus\b/i, "Bauhaus"], [/\bmcpaper\b/i, "McPaper"], [/\bconrad\b/i, "Conrad"], [/\buber\b/i, "Uber"], [/\bbolt\b/i, "Bolt"],
  [/\bionos\b/i, "IONOS"], [/\bstrato\b/i, "Strato"], [/\bhetzner\b/i, "Hetzner"], [/microsoft/i, "Microsoft"], [/\badobe\b/i, "Adobe"],
  [/\bapple\b/i, "Apple"], [/\bgoogle\b/i, "Google"], [/anthropic/i, "Anthropic"], [/openai/i, "OpenAI"], [/github/i, "GitHub"],
  [/\bhuk-?coburg\b/i, "HUK-COBURG"], [/\ballianz\b/i, "Allianz"], [/bg\s+verkehr/i, "BG Verkehr"],
];

const COMPANY_SUFFIX = /\b(gmbh|ag|kg|ohg|gbr|ug|e\.\s?k\.|e\.\s?v\.|se|ltd|inc|llc|s\.?à\s?r\.?l\.?|b\.v\.)\b|\binh\./i;
const NOT_A_NAME = /rechnung|quittung|kassenbon|kassenbeleg|beleg|kunde|datum|seite|tel\.?|fax|str\.|straße|strasse|www\.|https?:|@|ust-?id|steuer|iban|bic|summe|betrag|^\d/i;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function supplier(lines: string[], known: string[], own: string[]): Pick<ReceiptText, "supplier" | "supplierFrom"> {
  const ownRe = own.filter((o) => o.trim().length >= 3).map((o) => new RegExp(escapeRe(o.trim()), "i"));
  const isOwn = (l: string) => ownRe.some((re) => re.test(l));
  const foreign = lines.filter((l) => !isOwn(l));
  const foreignText = foreign.join("\n");
  // 1. Händler aus deinen bisherigen Ausgaben, der längste Treffer gewinnt („Aral Tankstelle Ludwigsburg“ vor „Aral“)
  const hit = known
    .filter((k) => k.trim().length >= 3 && !isOwn(k))
    .sort((a, b) => b.length - a.length)
    .find((k) => new RegExp(`(?<![\\p{L}\\d])${escapeRe(k.trim())}(?![\\p{L}\\d])`, "iu").test(foreignText));
  if (hit) return { supplier: hit.trim(), supplierFrom: "known" };
  // 2. Bekannte Marke
  const brand = BRANDS.find(([re]) => re.test(foreignText));
  if (brand) return { supplier: brand[1], supplierFrom: "brand" };
  // 3. Zeile mit Firmenzusatz, sonst die erste Zeile, die wie ein Name aussieht (Kopf des Belegs)
  const clean = (l: string) => l.split(/\s[·|•–-]\s|,\s/)[0]!.replace(/\s+/g, " ").trim().slice(0, 80);
  const company = foreign.slice(0, 25).map(clean).find((l) => COMPANY_SUFFIX.test(l) && /\p{L}{3}/u.test(l) && !/\d{5}/.test(l));
  if (company) return { supplier: company, supplierFrom: "guess" };
  const head = foreign.slice(0, 4).map(clean).find((l) => /\p{L}{3}/u.test(l) && !NOT_A_NAME.test(l) && (l.match(/\d/g)?.length ?? 0) <= 2);
  return head ? { supplier: head, supplierFrom: "guess" } : {};
}

const PAID_MARKS = /ec-?karte|girocard|kartenzahlung|kreditkarte|\bbar\b|\bbar\s?bezahlt|gegeben|r[üu]ckgeld|betrag\s+erhalten|bezahlt\s+(am|mit|per)|\bpaid\b|zahlung\s+erhalten|apple\s?pay|google\s?pay|terminal-?id|\btse\b/i;
const OPEN_MARKS = /zahlbar\s+(bis|innerhalb)|f[äa]llig\s+(am|bis)|bitte\s+([üu]berweisen|zahlen)|zahlungsziel|amount\s+due|due\s+date|[üu]berweisung\s+auf/i;

export function parseReceiptText(text: string, opts: { today: string; knownSuppliers?: string[]; ownNames?: string[] }): ReceiptText {
  const lines = text
    .replace(/ /g, " ")
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
  const out: ReceiptText = {};
  const gross = total(lines);
  if (gross != null) out.grossCents = gross;
  const date = receiptDate(lines, opts.today);
  if (date) out.date = date;
  const number = receiptNumber(lines);
  if (number) out.number = number;
  const rate = vatRate(text);
  if (rate != null) out.vatRate = rate;
  Object.assign(out, supplier(lines, opts.knownSuppliers ?? [], opts.ownNames ?? []));
  // Lastschrift/Abbuchung zählt nicht als bezahlt: Das Datum kommt dann aus dem Kontoauszug.
  if (OPEN_MARKS.test(text)) out.paid = false;
  else if (PAID_MARKS.test(text)) out.paid = true;
  return out;
}
