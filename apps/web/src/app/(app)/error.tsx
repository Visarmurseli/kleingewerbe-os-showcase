"use client";
import { useEffect } from "react";

/** Statt der englischen Standardseite: verständliche Meldung mit Neu-laden-Knopf. */
export default function Fehler({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="mx-auto max-w-xl space-y-3 p-6">
      <h1 className="text-2xl font-bold tracking-tight">Da ist etwas schiefgelaufen</h1>
      <p className="text-sm text-neutral-600">
        Die Seite konnte nicht geladen werden. Versuch es noch einmal. Wenn der Fehler bleibt, schick einen Screenshot dieser Seite
        {error.digest ? <> mit der Fehlernummer <code className="rounded bg-neutral-100 px-1">{error.digest}</code></> : null}.
      </p>
      <div className="flex gap-2">
        <button onClick={() => reset()} className="btn-primary">Noch einmal versuchen</button>
        <a href="/" className="btn-secondary">Zur Übersicht</a>
      </div>
    </main>
  );
}
