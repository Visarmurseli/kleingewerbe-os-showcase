import type { organizations } from "@kos/db/schema";
import { formatIban } from "@kos/core";
import { euroInput } from "../../einsaetze/defaults";

/** Firmendaten als Formularwerte (für die drei Seiten Firmendaten, Steuer, Bank und die Einrichtung). */
export function companyValues(o: typeof organizations.$inferSelect): Record<string, string> {
  return {
    name: o.name, ownerName: o.ownerName ?? "", street: o.street ?? "", postalCode: o.postalCode ?? "", city: o.city ?? "",
    email: o.email ?? "", phone: o.phone ?? "", website: o.website ?? "", taxNumber: o.taxNumber ?? "", vatId: o.vatId ?? "",
    bankName: o.bankName ?? "", iban: o.iban ? formatIban(o.iban) : "", bic: o.bic ?? "", taxMode: o.taxMode,
    businessStartedOn: o.businessStartedOn ?? "",
    incomeTaxPrepayments: o.incomeTaxPrepayments ? "on" : "", tradeTaxPrepayments: o.tradeTaxPrepayments ? "on" : "",
    otherIncomeCents: o.otherIncomeCents ? euroInput(o.otherIncomeCents) : "", churchTaxRate: String(o.churchTaxRate), tradeTaxRate: String(o.tradeTaxRate),
  };
}
