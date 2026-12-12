import { addDays, type TaxDeadline, taxDeadlines } from "@kos/core";
import type { organizations } from "@kos/db/schema";

type Org = Pick<typeof organizations.$inferSelect, "businessStartedOn" | "taxMode" | "incomeTaxPrepayments" | "tradeTaxPrepayments">;

/** Steuerfristen der Firma im Zeitraum, ab dem Jahr des Tätigkeitsbeginns. */
export function orgTaxDeadlines(org: Org, from: string, to: string): TaxDeadline[] {
  return taxDeadlines({
    from, to,
    businessStartedOn: org.businessStartedOn,
    taxMode: org.taxMode,
    incomeTaxPrepayments: org.incomeTaxPrepayments,
    tradeTaxPrepayments: org.tradeTaxPrepayments,
  });
}

/** Für die Übersicht: alles in den nächsten 120 Tagen, dazu immer die nächste Steuererklärung. */
export function upcomingTaxDeadlines(org: Org, today: string): TaxDeadline[] {
  const all = orgTaxDeadlines(org, today, addDays(today, 430));
  const soon = all.filter((d) => d.date <= addDays(today, 120));
  const nextReturn = all.find((d) => d.kind === "return");
  return nextReturn && !soon.includes(nextReturn) ? [...soon, nextReturn] : soon;
}

/** Tage bis zum Datum (beide YYYY-MM-DD). */
export const daysUntil = (date: string, today: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
