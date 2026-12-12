import { type Cents, roundCents } from "./money";
import { KLEINUNTERNEHMER_HINWEIS, type TaxMode, type VatRate } from "./tax";

export type InvoiceLineInput = {
  description: string;
  quantity: number;
  unit: string;
  unitPriceNet: Cents;
  vatRate: VatRate;
};

export type VatBreakdown = { rate: VatRate; net: Cents; vat: Cents };

export type InvoiceTotals = {
  lines: Array<InvoiceLineInput & { lineNet: Cents }>;
  net: Cents;
  vat: Cents;
  gross: Cents;
  breakdown: VatBreakdown[];
  notes: string[];
};

/**
 * Berechnet Rechnungssummen wie EN 16931 es verlangt:
 * Positionsnetto gerundet, Umsatzsteuer je Steuersatz auf die Summe der Nettobeträge.
 */
export function calculateInvoice(lines: InvoiceLineInput[], mode: TaxMode): InvoiceTotals {
  const effective = lines.map((l) => ({
    ...l,
    vatRate: (mode === "kleinunternehmer" ? 0 : l.vatRate) as VatRate,
    lineNet: roundCents(l.quantity * l.unitPriceNet),
  }));

  const byRate = new Map<VatRate, Cents>();
  for (const l of effective) byRate.set(l.vatRate, (byRate.get(l.vatRate) ?? 0) + l.lineNet);

  const breakdown: VatBreakdown[] = [...byRate.entries()]
    .sort(([a], [b]) => b - a)
    .map(([rate, net]) => ({ rate, net, vat: roundCents((net * rate) / 100) }));

  const net = breakdown.reduce((s, b) => s + b.net, 0);
  const vat = breakdown.reduce((s, b) => s + b.vat, 0);
  const notes = mode === "kleinunternehmer" ? [KLEINUNTERNEHMER_HINWEIS] : [];

  return { lines: effective, net, vat, gross: net + vat, breakdown, notes };
}
