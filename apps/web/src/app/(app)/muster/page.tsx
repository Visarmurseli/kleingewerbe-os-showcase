import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Input, LinkButton, Panel, Select, Textarea } from "@/components/form";
import { IconMore } from "@/components/icons";
import { Menu } from "@/components/menu";
import { Callout, EmptyState, Skeleton, StatusPill, type Tone } from "@/components/states";
import { SheetDemo } from "./sheet-demo";
import { ToastDemo } from "./toast-demo";

export const metadata: Metadata = { title: "Musterseite" };

const TONES: [Tone, string][] = [["neutral", "Entwurf"], ["success", "Bezahlt"], ["warning", "Offen"], ["danger", "Überfällig"]];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="eyebrow text-muted">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Alle Bausteine von Klar in allen Zuständen auf einer Seite: zum Ansehen beim Gestalten und für die
 * Barrierefreiheits-Prüfung (axe) in der CI. Nur in der Entwicklung oder mit KOS_MUSTER=1 erreichbar.
 */
export default async function Muster() {
  await connection();
  if (process.env.NODE_ENV === "production" && process.env.KOS_MUSTER !== "1") notFound();

  return (
    <main className="mx-auto max-w-4xl space-y-10 p-4 sm:p-6">
      <div>
        <p className="eyebrow text-muted">Designsystem Klar</p>
        <h1 className="page-title">Musterseite</h1>
        <p className="mt-1 text-sm text-muted">Jeder Baustein in jedem Zustand. Nur in der Entwicklung sichtbar.</p>
      </div>

      <Section title="Schrift">
        <div className="card space-y-2 p-5">
          <p className="page-title">Seitenüberschrift</p>
          <p className="text-[1.0625rem] font-semibold">Abschnitt</p>
          <p className="eyebrow text-muted">Gruppe</p>
          <p className="text-sm">Fließtext in Inter. <a href="#schrift" className="link">Ein Link ist immer unterstrichen.</a></p>
          <p className="text-sm text-muted">Nebentext in muted, z. B. Datum oder Hinweis unter einem Feld.</p>
        </div>
      </Section>

      <Section title="Knöpfe">
        <div className="card flex flex-wrap items-center gap-3 p-5">
          <button type="button" className="btn-primary">Speichern</button>
          <button type="button" className="btn-secondary">Abbrechen</button>
          <button type="button" className="btn-small">Klein</button>
          <button type="button" className="btn-danger">Löschen</button>
        </div>
        <div className="card flex flex-wrap items-center gap-3 p-5">
          <button type="button" className="btn-primary" disabled>Speichern</button>
          <button type="button" className="btn-secondary" disabled>Abbrechen</button>
          <button type="button" className="btn-small" disabled>Klein</button>
          <button type="button" className="btn-danger" disabled>Löschen</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="#knoepfe" className="chip-active" aria-current="true">Alle</a>
          <a href="#knoepfe" className="chip">Offen</a>
          <a href="#knoepfe" className="chip">Bezahlt</a>
        </div>
      </Section>

      <Section title="Felder">
        <div className="card grid gap-4 p-5 sm:grid-cols-2">
          <Input label="Name" name="name" defaultValue="Autohaus Berger GmbH" />
          <Input label="E-Mail" name="email" type="email" placeholder="rechnung@beispiel.de" hint="Dorthin gehen Rechnungen." />
          <Input label="PLZ" name="plz" defaultValue="7163" error="Die PLZ hat fünf Ziffern." />
          <Input label="Kundennummer" name="nr" defaultValue="K-1001" disabled />
          <Select label="Zahlungsziel" name="ziel" defaultValue="14">
            <option value="7">7 Tage</option>
            <option value="14">14 Tage</option>
          </Select>
          <Textarea label="Notiz" name="notiz" defaultValue="Schlüssel liegt beim Empfang." />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" defaultChecked /> Rechnung per E-Mail</label>
        </div>
      </Section>

      <Section title="Status">
        <div className="card flex flex-wrap gap-2 p-5">
          {TONES.map(([tone, label]) => <StatusPill key={tone} tone={tone}>{label}</StatusPill>)}
        </div>
      </Section>

      <Section title="Hinweise">
        {TONES.map(([tone, label]) => (
          <Callout key={tone} tone={tone} title={`Hinweis: ${label}`}>Text des Hinweises mit <a href="#hinweise" className="link">einem Link</a>.</Callout>
        ))}
      </Section>

      <Section title="Seitenkopf und Menü">
        <p className="text-sm text-neutral-600">Rechts im Seitenkopf genau eine Hauptaktion, alles Weitere im Menü „…“ (Pfeiltasten, Esc).</p>
        <div className="flex items-center gap-2">
          <LinkButton href="/muster" primary>Monatsabschluss</LinkButton>
          <Menu label="Weitere Aktionen" className="btn-secondary size-9 px-0" items={[
            { href: "/muster", label: "Anlage EÜR", sub: "Werte für Mein ELSTER" },
            { href: "/muster", label: "Journal als CSV", sub: "alle Buchungen des Jahres" },
          ]}><IconMore width={18} height={18} /></Menu>
        </div>
      </Section>

      <Section title="Sheet">
        <p className="text-sm text-neutral-600">Von unten, auf dem nativen Dialog. Auf dem iPhone für Erfassen und Mehr, später für Zahlung und Festschreiben.</p>
        <div><SheetDemo /></div>
      </Section>

      <Section title="Rückmeldung">
        <ToastDemo />
      </Section>

      <Section title="Fläche">
        <Panel title="Rechnungen" action={<button type="button" className="btn-small">Alle</button>}>
          <ul className="divide-y divide-neutral-100 text-sm">
            <li className="flex items-center justify-between gap-3 py-2"><span>RE-2026-0001 · Autohaus Berger</span><StatusPill tone="danger">Überfällig</StatusPill></li>
            <li className="flex items-center justify-between gap-3 py-2"><span>RE-2026-0002 · Anna Weber</span><StatusPill tone="success">Bezahlt</StatusPill></li>
          </ul>
        </Panel>
      </Section>

      <Section title="Leere Liste">
        <EmptyState title="Noch keine Kunden" action={<button type="button" className="btn-primary">Kunden anlegen</button>}>
          Lege deinen ersten Kunden an, dann kannst du Einsätze erfassen und Rechnungen schreiben.
        </EmptyState>
      </Section>

      <Section title="Laden">
        <div className="card space-y-3 p-5">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </Section>
    </main>
  );
}
