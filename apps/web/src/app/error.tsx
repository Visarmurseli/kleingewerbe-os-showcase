"use client";
import { useEffect } from "react";

/** Fehler außerhalb des angemeldeten Bereichs (Anmelden, Registrieren, Einrichtung). */
export default function Fehler({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="mx-auto mt-16 max-w-md space-y-3 card p-6">
      <h1 className="text-2xl font-bold tracking-tight">Da ist etwas schiefgelaufen</h1>
      <p className="text-sm text-neutral-600">
        Versuch es noch einmal. Läuft die App lokal, prüfe, ob Docker gestartet ist.
        {error.digest ? <> Fehlernummer: <code className="rounded bg-neutral-100 px-1">{error.digest}</code></> : null}
      </p>
      <button onClick={() => reset()} className="btn-primary">Noch einmal versuchen</button>
    </main>
  );
}
