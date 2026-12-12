import { formatEuro, formatIban, type IncomingEInvoice } from "@kos/core";
import { formatDate } from "@/lib/invoices";

const TYPES: Record<string, string> = { "380": "Rechnung", "381": "Gutschrift", "384": "Korrigierte Rechnung", "326": "Teilrechnung", "875": "Teilschlussrechnung", "877": "Schlussrechnung" };

/** Lesbare Darstellung einer E-Rechnung (Pflicht beim Empfang: Inhalt muss lesbar sein). */
export function EInvoiceView({ e }: { e: IncomingEInvoice }) {
  const s = e.seller;
  const eur = (c: number | null) => (c == null ? "–" : formatEuro(c));
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap justify-between gap-4">
        <div>
          <p className="font-medium">{s.name}</p>
          {s.street && <p>{s.street}</p>}
          <p>{[s.postalCode, s.city].filter(Boolean).join(" ")}</p>
          {(s.vatId || s.taxNumber) && <p className="text-muted">{s.vatId ? `USt-IdNr. ${s.vatId}` : `St.-Nr. ${s.taxNumber}`}</p>}
          {s.email && <p className="text-muted">{s.email}</p>}
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-right">
          <dt className="text-muted">{TYPES[e.typeCode ?? ""] ?? "Beleg"}</dt><dd className="font-medium">{e.number ?? "–"}</dd>
          <dt className="text-muted">Datum</dt><dd>{formatDate(e.issueDate)}</dd>
          {e.dueDate && (<><dt className="text-muted">Fällig</dt><dd>{formatDate(e.dueDate)}</dd></>)}
          {e.buyerReference && (<><dt className="text-muted">Käuferreferenz</dt><dd>{e.buyerReference}</dd></>)}
        </dl>
      </div>
      <table className="w-full">
        <thead><tr className="border-b border-neutral-300 text-left text-xs text-muted"><th className="py-1">Position</th><th className="py-1 text-right">Menge</th><th className="py-1 text-right">Netto</th></tr></thead>
        <tbody className="divide-y divide-neutral-100">
          {e.lines.map((l, i) => (
            <tr key={i}>
              <td className="py-1.5">{l.name}{l.description && <span className="block text-xs text-muted">{l.description}</span>}</td>
              <td className="py-1.5 text-right tabular-nums">{l.quantity?.toLocaleString("de-DE") ?? ""} {l.unit ?? ""}</td>
              <td className="py-1.5 text-right tabular-nums">{eur(l.netCents)}{l.vatRate != null && <span className="block text-xs text-muted">{l.vatRate} % USt.</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ml-auto grid max-w-xs grid-cols-2 gap-y-0.5 tabular-nums">
        <dt>Netto</dt><dd className="text-right">{eur(e.netCents)}</dd>
        {e.vatBreakdown.map((v, i) => (
          <div key={i} className="contents"><dt>USt. {v.rate} % ({v.category})</dt><dd className="text-right">{eur(v.vatCents)}</dd></div>
        ))}
        <dt className="font-semibold">Gesamt</dt><dd className="text-right font-semibold">{eur(e.grossCents)}</dd>
        {e.payableCents != null && e.payableCents !== e.grossCents && (<><dt>Zu zahlen</dt><dd className="text-right">{eur(e.payableCents)}</dd></>)}
      </dl>
      {e.vatBreakdown.some((v) => v.reason) && <p className="text-xs text-muted">{e.vatBreakdown.map((v) => v.reason).filter(Boolean).join(" · ")}</p>}
      {e.iban && <p>Zahlung an IBAN {formatIban(e.iban)}{e.bic ? `, BIC ${e.bic}` : ""}{e.paymentReference ? `, Verwendungszweck „${e.paymentReference}“` : ""}</p>}
      {e.notes.length > 0 && <div className="space-y-1 text-neutral-600">{e.notes.map((n, i) => <p key={i} className="whitespace-pre-line">{n}</p>)}</div>}
      <p className="text-xs text-muted">{e.syntax}-Syntax{e.profile ? ` · ${e.profile}` : ""}{e.currency && e.currency !== "EUR" ? ` · Währung ${e.currency}` : ""}</p>
    </div>
  );
}
