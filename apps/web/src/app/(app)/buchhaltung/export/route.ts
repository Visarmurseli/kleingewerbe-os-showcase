import { categoryLabel, todayLocal } from "@kos/core";
import { requireOrganization } from "@/lib/session";
import { loadJournal } from "@/lib/journal";

const num = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
/** Textzelle: Zeilenumbrüche entfernen, Formeln in Tabellenprogrammen verhindern, Semikolon quoten. */
const text = (v: string | null | undefined) => {
  const s = (v ?? "").replace(/\r?\n/g, " ");
  const safe = /^[=+\-@\t]/.test(s) ? `'${s}` : s;
  return /[;"]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Journal eines Jahres als CSV (Excel-tauglich: Semikolon, Komma, UTF-8 mit BOM). */
export async function GET(req: Request) {
  const { organization } = await requireOrganization();
  const jahr = new URL(req.url).searchParams.get("jahr") ?? "";
  const year = /^\d{4}$/.test(jahr) ? Number(jahr) : Number(todayLocal().slice(0, 4));
  const rows = await loadJournal(organization.id, year);
  const header = ["Datum", "Art", "Kategorie", "Netto", "USt", "USt-Satz", "Beleg", "Gegenpartei", "Beschreibung", "Gegenbuchung"];
  const lines = rows.map((r) => [
    r.date.split("-").reverse().join("."),
    r.direction === "income" ? "Einnahme" : "Ausgabe",
    text(categoryLabel(r.euerCategory)),
    num(r.netCents),
    num(r.vatCents),
    `${r.vatRate} %`,
    text(r.invoiceNumber ?? r.supplierReference ?? r.incomeReference),
    text(r.supplier ?? r.payer ?? r.invoiceCustomer),
    text(r.description ?? r.incomeDescription),
    r.reversal ? "ja" : "",
  ].join(";"));
  const csv = "﻿" + [header.join(";"), ...lines].join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="Journal-${year}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
