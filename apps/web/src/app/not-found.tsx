import Link from "next/link";

/** Unbekannte Adresse: deutsche Seite statt der englischen Standardseite. */
export default function NichtGefunden() {
  return (
    <main className="mx-auto mt-16 max-w-md space-y-3 card p-6">
      <p className="text-sm text-muted">Fehler 404</p>
      <h1 className="text-2xl font-bold tracking-tight">Diese Seite gibt es nicht</h1>
      <p className="text-sm text-neutral-600">Vielleicht hat sich die Adresse geändert oder der Eintrag wurde gelöscht.</p>
      <Link href="/" className="inline-block btn-primary">Zur Übersicht</Link>
    </main>
  );
}
