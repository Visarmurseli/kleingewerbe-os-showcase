import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Einstellungen als gruppierte Liste mit Zustand je Zeile und Einrichtung in 3 Schritten (Konzept v3, E2). */

test("Einstellungen: Liste mit Zustand, am Desktop links neben dem Inhalt; ein Teil speichert nur seine Felder", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "speichert; einmal am Desktop");
  await page.goto("/einstellungen");
  const liste = page.getByRole("navigation", { name: "Einstellungen" });
  await expect(liste.getByRole("heading")).toHaveText(["Firma", "Versand", "Automatik", "Sicherheit und Daten"]);
  await expect(liste.getByRole("link", { name: /Firmendaten.*Eingerichtet/ })).toBeVisible();
  await expect(liste.getByRole("link", { name: /E-Mail-Versand.*Nicht eingerichtet/ })).toBeVisible();
  await expect(liste.getByRole("link", { name: /Sicherheit.*Zwei-Faktor aus/ })).toBeVisible();

  // Steuer: Vorauszahlung ankreuzen; danach die Firmendaten speichern, das Häkchen bleibt
  await liste.getByRole("link", { name: /^Steuer/ }).click();
  await expect(page).toHaveURL(/\/einstellungen\/steuer$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Steuer");
  const seite = page.getByRole("navigation", { name: "Einstellungen" });
  await expect(seite.getByRole("link", { name: /^Steuer/ })).toHaveAttribute("aria-current", "page");
  const vorauszahlung = page.getByLabel("Das Finanzamt hat Einkommensteuer-Vorauszahlungen festgesetzt");
  await vorauszahlung.check();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  await seite.getByRole("link", { name: /^Firmendaten/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Firmendaten");
  await page.getByLabel("Telefon").fill("07141 123456");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();
  await seite.getByRole("link", { name: /^Steuer/ }).click();
  await expect(vorauszahlung).toBeChecked();
  await vorauszahlung.uncheck();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  // Bank: eine falsche IBAN wird markiert
  await seite.getByRole("link", { name: /^Bankverbindung/ }).click();
  await page.getByLabel("IBAN").fill("DE00 1234");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Diese IBAN ist ungültig. Bitte noch einmal prüfen.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});

test("Einstellungen am iPhone: Liste, Unterseite mit Zurück", async ({ page }, info) => {
  test.skip(info.project.name !== "handy", "iPhone");
  await page.goto("/einstellungen");
  await page.getByRole("link", { name: /Kalender-Abo/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kalender-Abo");
  await expect(page.getByRole("navigation", { name: "Einstellungen" })).toBeHidden();
  await page.getByRole("link", { name: "Einstellungen", exact: true }).first().click();
  await expect(page).toHaveURL(/\/einstellungen$/);
});

test.describe("Einrichtung", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("neues Konto: Firma, Steuer, Bank in 3 Schritten, dann Start", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "legt ein Konto an; einmal am Desktop");
    await page.goto("/registrieren");
    await page.getByLabel("Dein Name").fill("Erika Neu");
    await page.getByLabel("E-Mail").fill(`neu-${Date.now()}-${info.repeatEachIndex}@example.com`);
    await page.getByLabel("Passwort (mind. 10 Zeichen)").fill("neues-passwort-123");
    await page.getByRole("button", { name: "Konto anlegen" }).click();

    await expect(page).toHaveURL(/\/einrichtung$/);
    await expect(page.getByText("Schritt 1 von 3")).toBeVisible();
    await expect(page.getByLabel("Firmen- oder Geschäftsname *")).toHaveValue("Erika Neu");
    await page.getByLabel("Firmen- oder Geschäftsname *").fill("Neu IT-Service");
    await page.getByLabel("Straße und Hausnummer").fill("Hauptstraße 1");
    await page.getByLabel("PLZ").fill("70173");
    await page.getByLabel("Ort").fill("Stuttgart");
    await page.getByRole("button", { name: "Weiter" }).click();

    await expect(page.getByText("Schritt 2 von 3")).toBeVisible();
    await page.screenshot({ path: "e2e-ergebnis/bilder/desktop/einrichtung.png", animations: "disabled", caret: "hide" });
    await expect(page.getByRole("radio", { name: /Kleinunternehmer/ })).toBeChecked();
    await page.getByLabel("Tätigkeitsbeginn (laut Gewerbeanmeldung)").fill("2026-11-01");
    await page.getByRole("button", { name: "Weiter" }).click();

    await expect(page.getByText("Schritt 3 von 3")).toBeVisible();
    await page.getByLabel("IBAN").fill("DE02 1203 0000 0000 2020 51");
    await page.waitForLoadState("networkidle");
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
    await page.getByRole("button", { name: "Fertig" }).click();

    await expect(page).toHaveURL(/\/$/);
    // Anschrift, Bank und Tätigkeitsbeginn sind erledigt, die Steuernummer fehlt noch
    await expect(page.getByText(/Einrichtung 3 von 8/)).toBeVisible();
    await expect(page.getByText(/Weiter: Steuernummer eintragen/)).toBeVisible();
  });
});
