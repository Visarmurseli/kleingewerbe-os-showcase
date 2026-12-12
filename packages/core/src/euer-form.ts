import type { Cents } from "./money";
import type { TaxMode } from "./tax";

/**
 * Ausfüllhilfe für die Anlage EÜR: ordnet die Buchungen den Zeilen des amtlichen Vordrucks zu.
 *
 * Die Kennzahlen (Kz) sind seit Jahren gleich, die Zeilennummern verschieben sich fast jedes Jahr.
 * Mein ELSTER zeigt nur Zeilennummer und Bezeichnung, keine Kennzahlen.
 *
 * Zeilen 2026: abgeleitet aus dem Vordruck 2025 (BMF-Schreiben vom 29.08.2025) und den Änderungen 2026
 * (BMF-Schreiben vom 01.09.2026): neue Zeile 27 (Rücklage Tierbewertung, nur Land- und Forstwirte),
 * alle Betriebsausgaben ab Zeile 27 rücken um eine Zeile nach unten; die Betriebseinnahmen bleiben.
 */
export type EuerFormLine = { kz: string; line: number; label: string };

const FORM_2026 = {
  ku: { kz: "111", line: 12, label: "Betriebseinnahmen als umsatzsteuerlicher Kleinunternehmer (nach § 19 Abs. 1 UStG)" },
  kuNotTaxable: { kz: "119", line: 13, label: "davon nicht steuerbare Umsätze sowie Umsätze nach § 19 Abs. 2 Satz 1 Nr. 1 und 2 sowie Satz 2 UStG" },
  taxable: { kz: "112", line: 15, label: "Umsatzsteuerpflichtige Betriebseinnahmen (netto)" },
  notTaxable: { kz: "103", line: 16, label: "Umsatzsteuerfreie, nicht steuerbare und/oder umsatzsteuerlich begünstigte Betriebseinnahmen" },
  vatCollected: { kz: "140", line: 17, label: "Vereinnahmte Umsatzsteuer" },
  sumIncome: { kz: "159", line: 23, label: "Summe Betriebseinnahmen" },
  waren: { kz: "100", line: 28, label: "Waren, Rohstoffe und Hilfsstoffe einschließlich der Nebenkosten" },
  fremdleistungen: { kz: "110", line: 30, label: "Bezogene Fremdleistungen" },
  gwg: { kz: "132", line: 37, label: "Aufwendungen für geringwertige Wirtschaftsgüter (GWG)" },
  miete: { kz: "150", line: 40, label: "Miete/Pacht für Geschäftsräume und betrieblich genutzte Grundstücke" },
  telekommunikation: { kz: "280", line: 44, label: "Aufwendungen für Telekommunikation (z. B. Telefon, Internet)" },
  reisenebenkosten: { kz: "221", line: 45, label: "Übernachtungs- und Reisenebenkosten bei Geschäftsreisen" },
  fortbildung: { kz: "281", line: 46, label: "Fortbildungskosten (ohne Reisekosten)" },
  rechtsberatung: { kz: "194", line: 47, label: "Kosten für Rechts- und Steuerberatung, Buchführung" },
  versicherungen: { kz: "223", line: 50, label: "Beiträge, Gebühren, Abgaben und Versicherungen (ohne solche für Gebäude und Kraftfahrzeuge)" },
  edv: { kz: "228", line: 51, label: "Laufende EDV-Kosten (z. B. Beratung, Wartung, Reparatur)" },
  arbeitsmittel: { kz: "229", line: 52, label: "Arbeitsmittel (z. B. Bürobedarf, Porto, Fachliteratur)" },
  werbung: { kz: "224", line: 55, label: "Werbekosten (z. B. Inserate, Werbespots, Plakate)" },
  vatPaid: { kz: "185", line: 58, label: "Gezahlte Vorsteuerbeträge" },
  uebrige: { kz: "183", line: 61, label: "Übrige unbeschränkt abziehbare Betriebsausgaben" },
  fahrtkosten: { kz: "146", line: 71, label: "Sonstige tatsächliche Fahrtkosten (z. B. Treibstoff, Reparaturen, öffentliche Verkehrsmittel)" },
  sumExpenses: { kz: "199", line: 76, label: "Summe Betriebsausgaben" },
} satisfies Record<string, EuerFormLine>;

type FormKey = keyof typeof FORM_2026;
/** Jahre, für die die Zeilen gepflegt sind. Für andere Jahre gelten die des nächstliegenden, mit Hinweis. */
const FORMS: Record<number, Record<FormKey, EuerFormLine>> = { 2026: FORM_2026 };

const INCOME_KEYS: FormKey[] = ["ku", "kuNotTaxable", "taxable", "notTaxable", "vatCollected"];

/** Ausgabenkategorie der App → Zeile der Anlage EÜR */
const EXPENSE_LINE: Record<string, FormKey> = {
  reisekosten: "fahrtkosten",
  kfz: "fahrtkosten",
  fremdleistungen: "fremdleistungen",
  waren: "waren",
  telekommunikation: "telekommunikation",
  software: "edv",
  gwg: "gwg",
  buero: "arbeitsmittel",
  versicherungen: "versicherungen",
  rechtsberatung: "rechtsberatung",
  werbung: "werbung",
  fortbildung: "fortbildung",
  miete: "miete",
  bank: "uebrige",
  sonstige: "uebrige",
};

/** Hotel und Co. stehen in der Kategorie Reisekosten, gehören aber in die Zeile Übernachtungs- und Reisenebenkosten */
const OVERNIGHT = /\b(hotels?|motel|ibis|airbnb|booking\.com|übernachtung\w*|pension|hostel|b&b|gasthof|gästehaus)\b/i;

export type EuerFormRow = {
  direction: "income" | "expense";
  euerCategory: string;
  netCents: Cents;
  vatCents: Cents;
  /** Lieferant oder Beschreibung, um Übernachtungen zu erkennen */
  text?: string | null;
};

export type EuerFormEntry = EuerFormLine & {
  cents: Cents;
  /** Woraus sich der Betrag zusammensetzt (Kategorien der App) */
  parts: { label: string; cents: Cents; count: number }[];
};

export type EuerForm = {
  year: number;
  /** Jahr des Vordrucks, dessen Zeilen gezeigt werden */
  formYear: number;
  exact: boolean;
  income: EuerFormEntry[];
  expenses: EuerFormEntry[];
  sumIncome: EuerFormEntry;
  sumExpenses: EuerFormEntry;
  profit: Cents;
};

export function euerFormYear(year: number) {
  const years = Object.keys(FORMS).map(Number).sort((a, b) => a - b);
  const formYear = years.includes(year) ? year : (year < years[0]! ? years[0]! : years.filter((y) => y <= year).at(-1)!);
  return { formYear, exact: formYear === year };
}

/**
 * Rechnet die Buchungen eines Jahres in die Zeilen der Anlage EÜR um.
 * Kleinunternehmer: alle Einnahmen in Zeile 12, Einnahmen ohne Umsatz (z. B. Schadensersatz) zusätzlich als „davon“.
 * Regelbesteuerung: netto, Umsatzsteuer und Vorsteuer in eigenen Zeilen.
 */
export function buildEuerForm(rows: EuerFormRow[], taxMode: TaxMode, year: number, labelOf: (category: string) => string): EuerForm {
  const { formYear, exact } = euerFormYear(year);
  const form = FORMS[formYear]!;
  const acc = new Map<FormKey, Map<string, { cents: Cents; count: number }>>();
  const add = (key: FormKey, part: string, cents: Cents) => {
    if (cents === 0) return;
    const parts = acc.get(key) ?? new Map<string, { cents: Cents; count: number }>();
    const p = parts.get(part) ?? { cents: 0, count: 0 };
    p.cents += cents;
    p.count += 1;
    parts.set(part, p);
    acc.set(key, parts);
  };
  const ku = taxMode === "kleinunternehmer";
  let sumIncome = 0, sumExpenses = 0;

  for (const r of rows) {
    const label = labelOf(r.euerCategory);
    if (r.direction === "income") {
      const notRevenue = r.euerCategory === "sonstige_einnahmen";
      if (ku) {
        add("ku", label, r.netCents + r.vatCents);
        if (notRevenue) add("kuNotTaxable", label, r.netCents + r.vatCents);
        sumIncome += r.netCents + r.vatCents;
      } else {
        add(notRevenue ? "notTaxable" : "taxable", label, r.netCents);
        add("vatCollected", "Umsatzsteuer auf Einnahmen", r.vatCents);
        sumIncome += r.netCents + r.vatCents;
      }
    } else {
      let key = EXPENSE_LINE[r.euerCategory] ?? "uebrige";
      let partLabel = label;
      if (r.euerCategory === "reisekosten" && OVERNIGHT.test(r.text ?? "")) {
        key = "reisenebenkosten";
        partLabel = `${label}: Übernachtungen`;
      }
      // Kleinunternehmer ziehen keine Vorsteuer ab: der Bruttobetrag ist die Ausgabe
      add(key, partLabel, ku ? r.netCents + r.vatCents : r.netCents);
      if (!ku) add("vatPaid", "Vorsteuer auf Ausgaben", r.vatCents);
      sumExpenses += r.netCents + r.vatCents;
    }
  }

  const entry = (key: FormKey): EuerFormEntry => {
    const parts = [...(acc.get(key) ?? new Map()).entries()]
      .map(([label, p]) => ({ label, cents: p.cents, count: p.count }))
      .sort((a, b) => b.cents - a.cents);
    return { ...form[key], cents: parts.reduce((s, p) => s + p.cents, 0), parts };
  };
  const pick = (keys: FormKey[]) => keys.filter((k) => acc.has(k)).map(entry).sort((a, b) => a.line - b.line);
  const income = pick(INCOME_KEYS);
  // Kleinunternehmer ohne Einnahmen: Zeile 12 trotzdem zeigen, sie ist die wichtigste
  if (ku && !income.some((e) => e.kz === form.ku.kz)) income.unshift({ ...form.ku, cents: 0, parts: [] });

  return {
    year,
    formYear,
    exact,
    income,
    expenses: pick((Object.keys(form) as FormKey[]).filter((k) => !INCOME_KEYS.includes(k) && k !== "sumIncome" && k !== "sumExpenses")),
    sumIncome: { ...form.sumIncome, cents: sumIncome, parts: [] },
    sumExpenses: { ...form.sumExpenses, cents: sumExpenses, parts: [] },
    profit: sumIncome - sumExpenses,
  };
}

/** Betrag so, wie ELSTER ihn im Feld erwartet: ohne Tausenderpunkt, mit Komma */
export const elsterAmount = (cents: Cents) => {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
};
