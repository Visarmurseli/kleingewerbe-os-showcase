"use client";
import { directionsUrl, formatEuro } from "@kos/core";
import Link from "next/link";
import { useState, useTransition } from "react";
import { calculateRoute, type RouteResult } from "./route-action";

const kmText = (km: number) => km.toLocaleString("de-DE", { maximumFractionDigits: 1, useGrouping: false });

/**
 * „Strecke berechnen“ unter Abholort und Zielort: trägt die km ein und schlägt bei Pauschalen einen Preis vor.
 * Ohne Schlüssel nur ein Link zur Strecke in Google Maps.
 */
export function RouteHelper({ from, to, customerId, jobId, configured, unit, kilometers, onKilometers, onPrice }: {
  from: string; to: string; customerId?: string; jobId?: string; configured: boolean;
  unit: string; kilometers: string; onKilometers: (km: string) => void; onPrice: (cents: number) => void;
}) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<{ for: string; r: RouteResult } | null>(null);
  const ready = from.trim() !== "" && to.trim() !== "";
  if (!ready) return null;
  const current = res && res.for === `${from}|${to}` ? res.r : null;
  const maps = (
    <a href={directionsUrl(from, to)} target="_blank" rel="noreferrer" className="link">Strecke in Google Maps ansehen</a>
  );

  if (!configured) {
    return (
      <p className="text-xs text-neutral-600">
        {maps}. Die Kilometer kann die App auch selbst ausrechnen, mit einem kostenlosen Schlüssel unter{" "}
        <Link href="/einstellungen/strecke" className="link">Einstellungen → Strecke</Link>.
      </p>
    );
  }

  function run() {
    const key = `${from}|${to}`;
    start(async () => {
      const r = await calculateRoute({ from, to, customerId: customerId || undefined, jobId });
      setRes({ for: key, r });
      if (!("error" in r) && !kilometers.trim()) onKilometers(kmText(r.km));
    });
  }

  const priced = unit !== "km" && unit !== "Std";
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      <button type="button" className="btn-small" onClick={run} disabled={pending}>
        {pending ? "Berechne …" : current && !("error" in current) ? "Neu berechnen" : "Strecke berechnen"}
      </button>
      {current && "error" in current && (
        <p className="text-red-700">{current.error} {maps}</p>
      )}
      {current && !("error" in current) && (
        <div className="space-y-1.5 rounded-md bg-neutral-50 px-3 py-2">
          <p>
            Strecke <strong>{kmText(current.km)} km</strong>, Fahrzeit etwa {current.driveTime}.
            {kilometers.trim() && kilometers.trim() !== kmText(current.km) && (
              <> Eingetragen sind {kilometers} km.{" "}
                <button type="button" className="link" onClick={() => onKilometers(kmText(current.km))}>{kmText(current.km)} km übernehmen</button>
              </>
            )}
            {unit !== "km" && kilometers.trim() === kmText(current.km) && <span className="text-muted"> Wird beim Einsatz gespeichert.</span>}
          </p>
          {priced && current.suggestion && (
            <p>
              Preisvorschlag <strong>{formatEuro(current.suggestion.priceCents)}</strong>{" "}
              <span className="text-muted">
                (etwa {formatEuro(current.suggestion.perKmCents)} je km wie bei {current.suggestion.basis === 1 ? "einer früheren Fahrt" : `${current.suggestion.basis} früheren Fahrten`}
                {current.suggestion.sameCustomer ? " für diesen Kunden" : ""})
              </span>{" "}
              <button type="button" className="link" onClick={() => onPrice(current.suggestion!.priceCents)}>Übernehmen</button>
            </p>
          )}
          {priced && !current.suggestion && (
            <p className="text-muted">Für einen Preisvorschlag fehlen noch frühere Fahrten mit Kilometern und Preis.</p>
          )}
          <p className="text-[11px] text-muted">Strecke: openrouteservice.org by HeiGIT, Kartendaten © OpenStreetMap</p>
        </div>
      )}
    </div>
  );
}
