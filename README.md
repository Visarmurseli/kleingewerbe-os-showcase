# Kleingewerbe OS

All-in-one Web-App für Einzelunternehmer und Kleingewerbe: Kunden, Aufträge, Termine, Angebote, Rechnungen und Buchhaltung (EÜR) an einem Ort. Ich habe sie für meinen eigenen Nebenbetrieb gebaut und setze sie dort produktiv ein.

> **Showcase-Fassung.** Dieses Repository zeigt den aktuellen Code ohne Entwicklungshistorie. Betriebsskripte für meinen eigenen Server und meine Datensicherung sind bewusst nicht enthalten. Alle Daten in Tests und Demos sind erfunden.

## Auf einen Blick

| | |
| --- | --- |
| **Stack** | TypeScript, Next.js 16, React 19, Tailwind 4, PostgreSQL, Drizzle ORM, Better Auth (inkl. 2FA) |
| **Umfang** | rund 27.000 Zeilen TypeScript, 28 Datenbank-Migrationen, 34 Test-Dateien (Vitest + Playwright) |
| **Qualität** | CI mit Typecheck, Unit- und End-to-End-Tests bei jedem Push |
| **Betrieb** | Docker Compose mit Caddy (HTTPS), läuft auf einer eigenen Cloud-VM |

## Funktionen

- **Rechnungen nach EN 16931** mit E-Rechnung (XRechnung/ZUGFeRD), Kleinunternehmerregelung (§ 19 UStG), lückenlose Nummernkreise, Storno statt Löschen (GoBD)
- **Buchhaltung (EÜR):** Einnahmen, Belege mit automatischer Belegerkennung, Kontoauszug-Import mit Zuordnungsregeln, Monatsabschluss, Steuer-Rücklage
- **Angebote, Mahnungen und Abo-Rechnungen**, Versand per E-Mail
- **Aufträge aus E-Mails**, Termine mit Kalender-Abo (iCal), Streckenberechnung
- **Fahrzeugüberführung:** digitales Übergabeprotokoll mit Schadensskizze
- **Steuer- und Fristenkalender**

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `apps/web` | Web-App (Next.js, Tailwind) |
| `packages/core` | Geschäftslogik ohne UI und Datenbank: Geld in Cent, Rechnungssummen nach EN 16931, Kleinunternehmerregelung (§ 19 UStG), Nummernkreise |
| `packages/db` | Datenbankschema (PostgreSQL, Drizzle ORM) und Migrationen |

## Lokal starten

Voraussetzungen: Node.js 22, pnpm 10, Docker.

```bash
pnpm install
cp .env.example apps/web/.env.local
docker compose up -d          # PostgreSQL auf Port 5432
pnpm db:migrate               # Schema anlegen
pnpm dev                      # Web-App auf http://localhost:3000
```

Unter http://localhost:3000/registrieren ein Konto anlegen, danach fragt die App nach den Firmendaten.

## Betrieb

- **Auf einem Server im Internet:** [docs/deployment.md](docs/deployment.md), Docker Compose mit PostgreSQL, Web-App und Caddy (HTTPS).

## Prüfen

```bash
pnpm test        # Unit-Tests (Vitest)
pnpm typecheck
pnpm build
```

## Design

Designsystem „Klar“: ruhige Grautöne, Schrift Inter, eine Akzentfarbe (Blau), weiche Karten statt Rahmen. Entwürfe und Komponenten sind in Figma gestaltet. Im Code stehen die Farben, Radien und Schatten in `apps/web/src/app/globals.css` (`@theme`), dazu wiederverwendbare Klassen wie `card`, `btn-primary`, `chip` und `link`.

## Grundregeln

- Geldbeträge immer als ganze Cent speichern und rechnen.
- Jede Tabelle hängt an `organization_id`.
- Festgeschriebene Rechnungen und Buchungen werden nie geändert, nur per Storno oder Gegenbuchung korrigiert (GoBD).
