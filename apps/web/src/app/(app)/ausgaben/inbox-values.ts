import type { inboxItems } from "@kos/db/schema";
import type { InboxEInvoice } from "@/lib/mailbox";

/** Vorbelegung aus einer Mail im Belegeingang (mit E-Rechnung genau, sonst Absender und Datum). */
export function inboxValues(i: typeof inboxItems.$inferSelect, today: string): Record<string, string> {
  const e = i.einvoice as InboxEInvoice | null;
  const received = i.receivedAt.toISOString().slice(0, 10);
  const date = e?.issueDate && e.issueDate <= today ? e.issueDate : received <= today ? received : today;
  return {
    // E-Rechnungen sind meist noch zu überweisen (der Kontoumsatz verknüpft sie später), Kassenbelege schon bezahlt.
    supplier: e?.supplier ?? i.fromName ?? "", description: i.subject?.slice(0, 200) ?? "", date, paidOn: e ? "" : date,
    gross: e?.grossCents != null ? (e.grossCents / 100).toFixed(2).replace(".", ",") : "",
    vatRate: String(e?.vatRates.length === 1 ? e.vatRates[0] : 19), euerCategory: "", supplierReference: e?.number ?? "", inboxItemId: i.id,
  };
}
