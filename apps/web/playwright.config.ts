import { defineConfig } from "@playwright/test";

/**
 * Oberflächen-Tests: Bildschirmfotos der wichtigsten Seiten bei 1440 und 390 px und Prüfung der Barrierefreiheit
 * mit axe-core. Braucht eine migrierte Datenbank mit Demo-Konto (pnpm demo-daten) und einen Produktions-Build.
 * Lokal: pnpm build && pnpm e2e. In der CI läuft das im Job "oberflaeche".
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e-ergebnis/spuren",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    colorScheme: "light",
    trace: "off",
    // Eigener Chromium, z. B. in der Cloud-Sitzung: PW_CHROMIUM=/pfad/zu/chrome
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  projects: [
    { name: "anmeldung", testMatch: /anmelden\.setup\.ts/ },
    {
      name: "desktop",
      dependencies: ["anmeldung"],
      use: { viewport: { width: 1440, height: 900 }, storageState: "e2e-ergebnis/anmeldung.json" },
    },
    {
      name: "handy",
      dependencies: ["anmeldung"],
      use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: "e2e-ergebnis/anmeldung.json" },
    },
    // Dunkelmodus (Konzept v3, E1): dieselben Seiten mit dunklem System, Bilder und axe auch hier
    {
      name: "desktop-dunkel",
      dependencies: ["anmeldung"],
      testMatch: /oberflaeche\.spec\.ts/,
      use: { viewport: { width: 1440, height: 900 }, colorScheme: "dark", storageState: "e2e-ergebnis/anmeldung.json" },
    },
    {
      name: "handy-dunkel",
      dependencies: ["anmeldung"],
      testMatch: /oberflaeche\.spec\.ts/,
      use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "dark", storageState: "e2e-ergebnis/anmeldung.json" },
    },
  ],
  webServer: {
    command: `pnpm exec next start --port ${PORT}`,
    url: `http://localhost:${PORT}/anmelden`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // KOS_REGISTRIERUNG: Der Test "Einrichtung" legt neben dem Demo-Konto ein weiteres an.
    env: { KOS_MUSTER: "1", KOS_REGISTRIERUNG: "offen", BETTER_AUTH_URL: `http://localhost:${PORT}` },
  },
});
