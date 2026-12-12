"use client";

/** Letzte Rettung, wenn sogar das Grundgerüst der Seite nicht lädt. Ersetzt das Root-Layout, braucht deshalb html und body. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="de">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#fafafa", color: "#171717", margin: 0 }}>
        <main style={{ maxWidth: 420, margin: "64px auto", padding: 24, background: "#fff", border: "1px solid #e5e5e5", borderRadius: 8 }}>
          <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>Die App konnte nicht geladen werden</h1>
          <p style={{ fontSize: 14, color: "#525252" }}>
            Läuft die App lokal, prüfe, ob Docker gestartet ist, und lade die Seite neu.
            {error.digest ? ` Fehlernummer: ${error.digest}` : ""}
          </p>
          <button onClick={() => reset()} style={{ padding: "8px 16px", borderRadius: 6, border: 0, background: "#171717", color: "#fff", fontSize: 14, cursor: "pointer" }}>
            Noch einmal versuchen
          </button>
        </main>
      </body>
    </html>
  );
}
