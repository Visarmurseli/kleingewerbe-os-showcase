import { formatEuro, type TaxReserve } from "@kos/core";
import Link from "next/link";

const percent = (share: number) => `${Math.round(share * 100)} %`;

/** Ein Satz unter der Rücklage: warum 0 €, oder wie viel Prozent vom Gewinn */
export function reserveNote(r: TaxReserve, profitCents: number): string {
  if (profitCents <= 0) return "Bisher kein Gewinn, also nichts zurückzulegen.";
  if (r.belowBasicAllowance) return `Mit dem übrigen Einkommen liegt der Gewinn unter dem Grundfreibetrag von ${formatEuro(r.basicAllowanceCents)}: keine Einkommensteuer.`;
  return `Etwa ${percent(r.share)} vom Gewinn.`;
}

/** Aufschlüsselung der Steuer-Rücklage für die Buchhaltung */
export function TaxReserveDetails({ r, profitCents, year }: { r: TaxReserve; profitCents: number; year: number }) {
  const rows: [string, number][] = [
    ["Einkommensteuer auf den Gewinn", r.incomeTaxCents],
    ...(r.solidarityCents ? [["Solidaritätszuschlag", r.solidarityCents] as [string, number]] : []),
    ...(r.churchCents ? [["Kirchensteuer", r.churchCents] as [string, number]] : []),
    ...(r.tradeTaxCents ? [["Gewerbesteuer (an die Gemeinde)", r.tradeTaxCents] as [string, number]] : []),
  ];
  return (
    <div className="space-y-3 text-sm">
      <p>
        Vom Gewinn {year} ({formatEuro(Math.max(0, profitCents))}) solltest du etwa <strong className="tabular-nums">{formatEuro(r.totalCents)}</strong> zurücklegen.{" "}
        <span className="text-neutral-600">{reserveNote(r, profitCents)}</span>
      </p>
      {r.totalCents > 0 && (
        <dl className="divide-y divide-neutral-100 border-y border-neutral-100">
          {rows.map(([label, cents]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-neutral-600">{label}</dt>
              <dd className="tabular-nums">{formatEuro(cents)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-xs text-muted">
        Grobe Schätzung nach dem Einkommensteuertarif {r.tariffYear}{!r.exactTariff && ` (der Tarif für ${year} ist noch nicht beschlossen)`}, für eine Einzelperson ohne Sonderausgaben und Freibeträge.
        Die Gewerbesteuer wird größtenteils auf die Einkommensteuer angerechnet. Übriges Einkommen, Kirchensteuer und Hebesatz stellst du in den{" "}
        <Link href="/einstellungen/steuer" className="link">Steuer-Einstellungen</Link> ein. Was das Finanzamt wirklich festsetzt, steht im Steuerbescheid.
      </p>
    </div>
  );
}
