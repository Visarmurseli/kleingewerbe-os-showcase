/**
 * Kontoauszüge lesen (CSV der gängigen deutschen Banken und CAMT.052/053) und Umsätze
 * offenen Rechnungen oder Ausgaben zuordnen.
 */
import { XMLParser } from "fast-xml-parser";
import type { Cents } from "./money";

export type BankRow = {
  bookingDate: string; // YYYY-MM-DD
  amountCents: Cents; // Eingang positiv, Ausgang negativ
  purpose: string;
  counterparty: string | null;
  counterpartyIban: string | null;
};

export type BankParseResult = { format: string; rows: BankRow[]; skipped: number };

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Zerlegt CSV mit Anführungszeichen, "" als Escape und Zeilenumbrüchen in Feldern. */
export function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9äöüß]/g, "");

/** Spaltennamen der Banken, jeweils normalisiert (klein, ohne Sonderzeichen). */
const COLS = {
  date: ["buchungstag", "buchungsdatum", "datum", "bookingdate", "buchung", "date"],
  valueDate: ["valutadatum", "valuta", "wertstellung", "valuedate"],
  amount: ["betrag", "betrageur", "betrag€", "umsatz", "umsatzineur", "amount", "amounteur", "betragineur"],
  debit: ["soll", "sollbetrag", "ausgang"],
  credit: ["haben", "habenbetrag", "eingang"],
  sign: ["sollhaben", "sh"],
  purpose: ["verwendungszweck", "vorgangverwendungszweck", "buchungsdetails", "purpose", "paymentreference", "zweck", "beschreibung"],
  bookingText: ["buchungstext", "umsatzart", "vorgang", "transaktionstyp"],
  counterparty: [
    "beguenstigterzahlungspflichtiger", "begünstigterzahlungspflichtiger", "namezahlungsbeteiligter", "auftraggeberempfänger",
    "auftraggeberbegünstigter", "empfängerauftraggeber", "zahlungsbeteiligter", "partnername", "name", "gegenkonto", "counterparty", "payee",
  ],
  payer: ["zahlungspflichtiger", "zahlungspflichtige", "auftraggeber"],
  payee: ["zahlungsempfänger", "zahlungsempfängerin", "empfänger", "begünstigter"],
  iban: ["kontonummeriban", "ibanzahlungsbeteiligter", "partneriban", "iban", "gegenkontoiban", "ibanauftraggeberempfänger", "accountnumber", "kontonummer"],
} as const;

function findCol(header: string[], names: readonly string[]): number {
  const h = header.map((x) => norm(x).replace(/in$/, "")); // "zahlungsempfängerin" -> "zahlungsempfänger"
  for (const n of names) {
    const i = h.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

/** "1.234,56", "-85,00 €", "85.00", "+1,234.56" → Cent. */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/[€\s]|EUR/gi, "").replace(/^\+/, "");
  if (!s) return null;
  let neg = false;
  if (s.endsWith("-")) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, "");
  else if (lastDot >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // 1.234 (Tausender)
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return neg ? -cents : cents;
}

/** "04.12.2026", "04.12.26", "2026-12-04" → "2026-12-04". */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(s);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return iso(y, Number(m[2]), Number(m[1]));
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  return null;
}

function iso(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const cleanIban = (s: string | undefined) => {
  const v = (s ?? "").replace(/\s+/g, "").toUpperCase();
  return /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v) ? v : null;
};

/** Liest eine CSV-Umsatzliste. Trennzeichen und Kopfzeile werden automatisch erkannt (Vorspann wie bei DKB oder ING wird übersprungen). */
export function parseBankCsv(text: string): BankParseResult {
  const t = text.replace(/^﻿/, "");
  const firstLines = t.split(/\r?\n/).slice(0, 40).join("\n");
  const delimiter = [";", "\t", ","].map((d) => ({ d, n: firstLines.split(d).length })).sort((a, b) => b.n - a.n)[0]!.d;
  const rows = splitCsv(t, delimiter);

  const headerIdx = rows.findIndex((r) => findCol(r, COLS.date) >= 0 && (findCol(r, COLS.amount) >= 0 || findCol(r, COLS.credit) >= 0));
  if (headerIdx < 0) throw new Error("In der Datei wurde keine Kopfzeile mit Buchungsdatum und Betrag gefunden.");
  const header = rows[headerIdx]!;
  const c = {
    date: findCol(header, COLS.date),
    valueDate: findCol(header, COLS.valueDate),
    amount: findCol(header, COLS.amount),
    debit: findCol(header, COLS.debit),
    credit: findCol(header, COLS.credit),
    sign: findCol(header, COLS.sign),
    purpose: findCol(header, COLS.purpose),
    bookingText: findCol(header, COLS.bookingText),
    counterparty: findCol(header, COLS.counterparty),
    payer: findCol(header, COLS.payer),
    payee: findCol(header, COLS.payee),
    iban: findCol(header, COLS.iban),
  };
  const out: BankRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(headerIdx + 1)) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
    const date = parseDate(get(c.date)) ?? parseDate(get(c.valueDate));
    let amount: number | null = null;
    if (c.amount >= 0) amount = parseAmount(get(c.amount));
    else {
      const cr = parseAmount(get(c.credit)), dr = parseAmount(get(c.debit));
      amount = cr ? Math.abs(cr) : dr ? -Math.abs(dr) : null;
    }
    if (amount !== null && c.sign >= 0 && /^s/i.test(get(c.sign))) amount = -Math.abs(amount);
    if (!date || amount === null || amount === 0) { skipped++; continue; }
    let counterparty = get(c.counterparty);
    if (!counterparty && (c.payer >= 0 || c.payee >= 0)) counterparty = amount > 0 ? get(c.payer) : get(c.payee);
    const purpose = [get(c.purpose), c.purpose < 0 ? get(c.bookingText) : ""].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    out.push({ bookingDate: date, amountCents: amount, purpose, counterparty: counterparty || null, counterpartyIban: cleanIban(get(c.iban)) });
  }
  return { format: "CSV", rows: out, skipped };
}

// ---------------------------------------------------------------------------
// CAMT.052 / CAMT.053
// ---------------------------------------------------------------------------

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", removeNSPrefix: true, parseTagValue: false, trimValues: true, htmlEntities: false });
type N = Record<string, unknown> | undefined;
const arr = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const txt = (v: unknown): string => (v === undefined || v === null ? "" : typeof v === "object" ? String((v as Record<string, unknown>)["#text"] ?? "") : String(v));
const at = (n: unknown, ...path: string[]): unknown => path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), n);

export function parseCamt(xmlText: string): BankParseResult {
  if (/<!DOCTYPE|<!ENTITY/i.test(xmlText)) throw new Error("XML mit DOCTYPE wird aus Sicherheitsgründen nicht gelesen.");
  const doc = xml.parse(xmlText) as Record<string, unknown>;
  const root = at(doc, "Document") as N;
  const body = (at(root, "BkToCstmrStmt") ?? at(root, "BkToCstmrAcctRpt")) as N;
  if (!body) throw new Error("Keine CAMT-Datei erkannt (erwartet camt.052 oder camt.053).");
  const isStmt = !!at(root, "BkToCstmrStmt");
  const out: BankRow[] = [];
  let skipped = 0;
  for (const stmt of arr((isStmt ? body.Stmt : body.Rpt) as N | N[])) {
    for (const e of arr(at(stmt, "Ntry") as N | N[])) {
      if (txt(at(e, "Sts", "Cd") ?? at(e, "Sts")).toUpperCase() === "PDNG") { skipped++; continue; }
      const credit = txt(at(e, "CdtDbtInd")) === "CRDT";
      const date = parseDate(txt(at(e, "BookgDt", "Dt")) || txt(at(e, "BookgDt", "DtTm")) || txt(at(e, "ValDt", "Dt")));
      const txs = arr(at(e, "NtryDtls") as N | N[]).flatMap((d) => arr(at(d, "TxDtls") as N | N[]));
      const entryAmount = parseAmount(txt(at(e, "Amt")));
      if (!date || entryAmount === null) { skipped++; continue; }
      // Sammelbuchungen mit mehreren Einzelumsätzen werden einzeln übernommen.
      const parts = txs.length > 1 ? txs : [txs[0]];
      for (const t of parts) {
        const amt = txs.length > 1 ? parseAmount(txt(at(t, "Amt") ?? at(t, "AmtDtls", "TxAmt", "Amt"))) ?? 0 : entryAmount;
        const party = credit ? (at(t, "RltdPties", "Dbtr") as N) : (at(t, "RltdPties", "Cdtr") as N);
        const acct = credit ? at(t, "RltdPties", "DbtrAcct") : at(t, "RltdPties", "CdtrAcct");
        const purpose = [...arr(at(t, "RmtInf", "Ustrd") as unknown).map(txt), txt(at(t, "RmtInf", "Strd", "CdtrRefInf", "Ref")), txt(at(e, "AddtlNtryInf"))]
          .filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
        out.push({
          bookingDate: date,
          amountCents: credit ? Math.abs(amt) : -Math.abs(amt),
          purpose,
          counterparty: txt(at(party, "Nm") ?? at(party, "Pty", "Nm")) || null,
          counterpartyIban: cleanIban(txt(at(acct, "Id", "IBAN"))),
        });
      }
    }
  }
  return { format: isStmt ? "CAMT.053" : "CAMT.052", rows: out, skipped };
}

/** Erkennt CSV oder CAMT am Inhalt. */
export function parseBankStatement(text: string): BankParseResult {
  return /^\s*(<\?xml|<Document)/.test(text.replace(/^﻿/, "")) ? parseCamt(text) : parseBankCsv(text);
}

/** Schlüssel für die Dublettenerkennung; occurrence zählt identische Zeilen innerhalb einer Datei. */
export function bankRowKey(r: BankRow, occurrence: number): string {
  return [r.bookingDate, r.amountCents, norm(r.purpose), norm(r.counterparty ?? ""), r.counterpartyIban ?? "", occurrence].join("|");
}

// ---------------------------------------------------------------------------
// Zuordnung
// ---------------------------------------------------------------------------

export type MatchCandidate = {
  /** income: Einnahme ohne eigene Rechnung, z. B. die Gutschrift eines Auftraggebers */
  kind: "invoice" | "expense" | "payment" | "income";
  id: string;
  /** Offener Betrag (Rechnung), Bruttobetrag (Ausgabe, Einnahme) oder Zahlbetrag (vorhandene Zahlung), immer positiv. */
  amountCents: Cents;
  /** Rechnungsnummer, Rechnungsnummer des Lieferanten oder Gutschriftnummer des Auftraggebers. */
  reference: string | null;
  name: string | null;
  iban?: string | null;
  date?: string | null;
};

export type Match = { candidate: MatchCandidate; score: number; confidence: "sicher" | "wahrscheinlich"; reasons: string[] };

const compact = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Kommt die Rechnungsnummer im Verwendungszweck vor? Toleriert fehlende Bindestriche und Leerzeichen. */
export function purposeMentions(purpose: string, reference: string): boolean {
  const ref = compact(reference);
  if (ref.length < 4) return false;
  const p = compact(purpose);
  if (p.includes(ref)) return true;
  // "RE-2026-0007" auch als "2026-0007" oder "2026/7"
  const m = /(\d{4})\D*0*(\d+)$/.exec(reference);
  if (m) {
    const re = new RegExp(`(^|\\D)${m[1]}\\D{0,3}0*${m[2]}(\\D|$)`);
    if (re.test(purpose)) return true;
  }
  return false;
}

function nameSimilar(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9äöüß]+/).filter((w) => w.length >= 4 && !["gmbh", "gbr", "mbh", "kg", "ohg", "und", "e.k."].includes(w));
  const wa = new Set(words(a));
  return words(b).some((w) => wa.has(w));
}

/**
 * Bewertet Kandidaten für einen Umsatz. Eingänge passen zu Rechnungen und Einnahmen ohne Rechnung, Ausgänge zu Ausgaben.
 * "sicher" heißt: Nummer im Verwendungszweck und Betrag stimmt, oder Betrag und Name/IBAN stimmen bei genau einem Kandidaten.
 */
export function matchTransaction(row: Pick<BankRow, "amountCents" | "purpose" | "counterparty" | "counterpartyIban">, candidates: MatchCandidate[]): Match | null {
  const amount = Math.abs(row.amountCents);
  const wanted = row.amountCents > 0 ? ["invoice", "payment", "income"] : ["expense"];
  const scored: Match[] = [];
  for (const c of candidates) {
    if (!wanted.includes(c.kind)) continue;
    const reasons: string[] = [];
    let score = 0;
    const amountOk = c.amountCents === amount;
    const refOk = !!c.reference && purposeMentions(row.purpose, c.reference);
    const ibanOk = !!c.iban && !!row.counterpartyIban && c.iban === row.counterpartyIban;
    const nameOk = nameSimilar(row.counterparty, c.name) || nameSimilar(row.purpose, c.name);
    if (refOk) { score += 60; reasons.push(`Nummer ${c.reference} im Verwendungszweck`); }
    if (amountOk) { score += 30; reasons.push("Betrag stimmt"); }
    else if (refOk && c.kind === "invoice" && amount < c.amountCents) { score += 5; reasons.push("Teilzahlung"); }
    if (ibanOk) { score += 20; reasons.push("IBAN bekannt"); }
    else if (nameOk) { score += 10; reasons.push("Name passt"); }
    if (!amountOk && !(refOk && c.kind === "invoice" && amount < c.amountCents)) continue; // ohne passenden Betrag keine Zuordnung
    if (score >= 30) scored.push({ candidate: c, score, confidence: "wahrscheinlich", reasons });
  }
  if (scored.length === 0) return null;
  // Bei Gleichstand geht eine bereits erfasste Zahlung vor einer neuen Zahlung auf dieselbe Rechnung.
  scored.sort((a, b) => b.score - a.score || (a.candidate.kind === "payment" ? -1 : 0) - (b.candidate.kind === "payment" ? -1 : 0));
  const best = scored[0]!;
  const rivals = scored.filter((m) => m !== best && m.candidate.reference !== best.candidate.reference);
  const tie = rivals.some((m) => m.score === best.score);
  if (tie) return null; // mehrere gleich gute Kandidaten: nicht raten
  if (best.score >= 90 || (best.score >= 40 && rivals.length === 0)) best.confidence = "sicher";
  return best;
}

/** Ein noch offener Umsatz, wie ihn die Vorschläge brauchen. */
export type OpenTransaction = Pick<BankRow, "bookingDate" | "amountCents" | "counterparty" | "counterpartyIban"> & { id: string; purpose: string | null };

/** Wie weit eine schon erfasste Zahlung, bezahlte Ausgabe oder eingegangene Einnahme vom Buchungstag abweichen darf, um verknüpft zu werden. */
export const LINK_WINDOW_DAYS = 14;

const dayNumber = (iso: string) => Date.parse(iso) / 86_400_000;

/**
 * Vorschläge für alle offenen Umsätze. Ein Kandidat wird höchstens einmal vergeben (ältester Umsatz zuerst),
 * schon erfasste Zahlungen und bezahlte Ausgaben nur, wenn das Datum nah am Buchungstag liegt.
 * Zahlungen und Ausgaben passen nur bei gleichem Betrag (siehe matchTransaction). Sie werden deshalb über den
 * Betrag nachgeschlagen statt jeden Umsatz gegen alle zu prüfen; so bleiben auch Tausende Umsätze schnell.
 */
export function suggestMatches(open: OpenTransaction[], candidates: MatchCandidate[]): Map<string, Match> {
  const out = new Map<string, Match>();
  const used = new Set<string>();
  const invoices = candidates.filter((c) => c.kind === "invoice");
  const remaining = new Map(invoices.map((c) => [c.id, c.amountCents]));
  const byAmount = new Map<number, { c: MatchCandidate; day: number | null }[]>();
  for (const c of candidates) {
    if (c.kind === "invoice") continue;
    const entry = { c, day: c.date ? dayNumber(c.date) : null };
    const list = byAmount.get(c.amountCents);
    if (list) list.push(entry);
    else byAmount.set(c.amountCents, [entry]);
  }
  for (const t of [...open].sort((a, b) => a.bookingDate.localeCompare(b.bookingDate))) {
    const day = dayNumber(t.bookingDate);
    const pool: MatchCandidate[] = [];
    // Rechnungen auch bei abweichendem Betrag (Teilzahlung mit Nummer), mit dem noch offenen Rest.
    if (t.amountCents > 0) {
      for (const c of invoices) {
        const left = remaining.get(c.id) ?? 0;
        if (left > 0 && !used.has(c.id)) pool.push({ ...c, amountCents: left });
      }
    }
    for (const { c, day: d } of byAmount.get(Math.abs(t.amountCents)) ?? []) {
      if (!used.has(c.id) && (d === null || Math.abs(d - day) <= LINK_WINDOW_DAYS)) pool.push(c);
    }
    const m = matchTransaction({ ...t, purpose: t.purpose ?? "" }, pool);
    if (!m) continue;
    out.set(t.id, m);
    if (m.candidate.kind === "invoice") {
      const left = (remaining.get(m.candidate.id) ?? 0) - Math.abs(t.amountCents);
      remaining.set(m.candidate.id, left);
      if (left <= 0) used.add(m.candidate.id);
    } else used.add(m.candidate.id);
  }
  return out;
}
