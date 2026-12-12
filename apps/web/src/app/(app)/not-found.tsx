import Link from "next/link";

/** Eintrag nicht gefunden (z. B. gelöschte Rechnung oder fremde ID), mit Navigation. */
export default function NichtGefunden() {
  return (
    <main className="mx-auto max-w-xl space-y-3 p-6">
      <h1 className="text-2xl font-bold tracking-tight">Nicht gefunden</h1>
      <p className="text-sm text-neutral-600">Diesen Eintrag gibt es nicht (mehr). Vielleicht wurde er gelöscht oder der Link ist veraltet.</p>
      <Link href="/" className="inline-block btn-primary">Zur Übersicht</Link>
    </main>
  );
}
