import { type Cents, roundCents } from "./money";
import type { TaxMode } from "./tax";

/** Ausgabenkategorien, angelehnt an die Anlage EÜR. */
export const EXPENSE_CATEGORIES = {
  reisekosten: "Reisekosten (Bahn, Bus, Taxi, Übernachtung)",
  kfz: "Kfz-Kosten (Kraftstoff, Wartung, Versicherung)",
  fremdleistungen: "Fremdleistungen (Subunternehmer)",
  waren: "Material und Waren",
  telekommunikation: "Telefon und Internet",
  software: "Software, EDV und Lizenzen",
  gwg: "Arbeitsmittel und Geräte bis 800 € netto (GWG)",
  buero: "Büromaterial und Porto",
  versicherungen: "Versicherungen, Beiträge und Gebühren",
  rechtsberatung: "Steuerberatung, Rechtsberatung, Buchführung",
  werbung: "Werbung und Marketing",
  fortbildung: "Fortbildung und Fachliteratur",
  miete: "Miete für Geschäftsräume",
  bank: "Kontoführung und Bankgebühren",
  sonstige: "Sonstige Betriebsausgaben",
} as const;
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES;

/** Händler, deren Kategorie klar ist. Reihenfolge zählt: Der erste Treffer gewinnt. */
const CATEGORY_RULES: [RegExp, ExpenseCategory][] = [
  [/\b(deutsche bahn|db (fernverkehr|regio|vertrieb|bahn)|bahn|flixbus|flixtrain|blablacar|taxi|uber|bolt|free ?now|hotel|motel|ibis|airbnb|vvs|mvv|hvv|bvg|rmv|vrr|kvv|naldo|deutschlandticket|nahverkehr)\b/i, "reisekosten"],
  [/\b(aral|shell|esso|jet|totalenergies|total|agip|eni|avia|omv|hem|tankstelle|tankcenter|apcoa|contipark|parkhaus|parken|maut|vignette)\b/i, "kfz"],
  [/\b(telekom|vodafone|o2|telef[oó]nica|1&1|congstar|fraenk|aldi talk|lidl connect|klarmobil|freenet|pyur)\b/i, "telekommunikation"],
  [/\b(adobe|microsoft|dropbox|github|hetzner|strato|ionos|all-inkl|netcup|lexoffice|sevdesk|canva|openai|anthropic|jetbrains)\b/i, "software"],
  [/\b(deutsche post|dhl|hermes|dpd|gls|porto|briefmarken?|mcpaper)\b/i, "buero"],
  [/\b(allianz|huk|axa|ergo|generali|devk|signal iduna|versicherung\w*|bg verkehr|berufsgenossenschaft|ihk|handwerkskammer|gewerbeamt|rundfunkbeitrag)\b/i, "versicherungen"],
  [/\b(steuerberat\w*|rechtsanw\w*|kanzlei|notar\w*)/i, "rechtsberatung"],
  [/\b(sparkasse|volksbank|raiffeisenbank|commerzbank|deutsche bank|postbank|dkb|n26|comdirect|kontoführung\w*)\b/i, "bank"],
  [/\b(vistaprint|flyeralarm|wir-machen-druck|google ads|meta ads)\b/i, "werbung"],
];

/** Schlägt anhand des Händlernamens eine Kategorie vor, z. B. „Deutsche Bahn“ → Reisekosten. Null, wenn unklar. */
export function guessExpenseCategory(supplier: string): ExpenseCategory | null {
  const s = supplier.trim();
  if (s.length < 2) return null;
  return CATEGORY_RULES.find(([re]) => re.test(s))?.[1] ?? null;
}

export const INCOME_CATEGORIES = {
  betriebseinnahmen: "Betriebseinnahmen",
  sonstige_einnahmen: "Sonstige Betriebseinnahmen (kein Umsatz)",
} as const;
export type IncomeCategory = keyof typeof INCOME_CATEGORIES;

/**
 * Einnahmen, die nicht zum Umsatz nach § 19 UStG zählen, z. B. Schadensersatz einer Versicherung.
 * In der EÜR sind sie trotzdem Betriebseinnahmen.
 */
export const NOT_REVENUE_CATEGORIES: readonly string[] = ["sonstige_einnahmen"];
export const countsAsRevenue = (category: string) => !NOT_REVENUE_CATEGORIES.includes(category);

export const categoryLabel = (key: string) =>
  (EXPENSE_CATEGORIES as Record<string, string>)[key] ?? (INCOME_CATEGORIES as Record<string, string>)[key] ?? key;

/**
 * Teilt einen Bruttobetrag in Netto und Vorsteuer.
 * Kleinunternehmer dürfen keine Vorsteuer abziehen: der volle Betrag ist Betriebsausgabe.
 */
export function splitGross(gross: Cents, vatRate: number, mode: TaxMode): { net: Cents; vat: Cents } {
  if (mode === "kleinunternehmer" || vatRate === 0) return { net: gross, vat: 0 };
  const net = roundCents((gross * 100) / (100 + vatRate));
  return { net, vat: gross - net };
}

export type LedgerRow = { date: string; direction: "income" | "expense"; netCents: Cents; vatCents: Cents; euerCategory: string };

export type EuerSummary = {
  income: Cents;
  /** Umsatz für die Kleinunternehmergrenze: Einnahmen ohne solche, die nicht zum Umsatz zählen. */
  revenue: Cents;
  expenses: Cents;
  profit: Cents;
  /** Vereinnahmte Umsatzsteuer und gezahlte Vorsteuer (nur Regelbesteuerung). */
  vatCollected: Cents;
  vatPaid: Cents;
  byCategory: { direction: "income" | "expense"; category: string; label: string; amount: Cents }[];
  byMonth: { month: number; income: Cents; expenses: Cents }[];
};

/**
 * EÜR nach dem Zufluss-/Abflussprinzip: Einnahmen und Ausgaben zählen im Jahr der Zahlung.
 * Bei Regelbesteuerung gehören Umsatzsteuer und Vorsteuer mit in die EÜR; hier werden sie getrennt ausgewiesen.
 */
export function summarizeEuer(rows: LedgerRow[]): EuerSummary {
  const cats = new Map<string, { direction: "income" | "expense"; amount: Cents }>();
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, income: 0, expenses: 0 }));
  let income = 0, revenue = 0, expenses = 0, vatCollected = 0, vatPaid = 0;
  for (const r of rows) {
    const key = `${r.direction}:${r.euerCategory}`;
    const c = cats.get(key) ?? { direction: r.direction, amount: 0 };
    c.amount += r.netCents;
    cats.set(key, c);
    const m = months[Number(r.date.slice(5, 7)) - 1]!;
    if (r.direction === "income") {
      income += r.netCents;
      if (countsAsRevenue(r.euerCategory)) revenue += r.netCents;
      vatCollected += r.vatCents;
      m.income += r.netCents;
    } else {
      expenses += r.netCents;
      vatPaid += r.vatCents;
      m.expenses += r.netCents;
    }
  }
  const byCategory = [...cats.entries()]
    .map(([key, v]) => {
      const category = key.split(":")[1]!;
      return { direction: v.direction, category, label: categoryLabel(category), amount: v.amount };
    })
    .filter((c) => c.amount !== 0)
    .sort((a, b) => (a.direction === b.direction ? b.amount - a.amount : a.direction === "income" ? -1 : 1));
  return { income, revenue, expenses, profit: income - expenses, vatCollected, vatPaid, byCategory, byMonth: months };
}
