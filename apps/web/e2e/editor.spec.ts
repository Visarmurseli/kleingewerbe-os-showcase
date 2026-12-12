import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ENTWURF_ID } from "./konto";

/** Rechnungs- und Angebotseditor (Konzept v3, D1): speichert von selbst, Vorschau, Positions-Auswahl, Festschreiben im Sheet. */

test("Editor: Position frei anlegen, speichert von selbst, Rückgängig, festschreiben im Sheet", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ablauf einmal am Desktop; das iPhone prüft der nächste Test");
  // Ein Angebot, damit die Rechnungsentwürfe im Eingang (start.spec) gleich bleiben
  await page.goto("/angebote/neu");
  const kunde = page.getByLabel("Kunde");
  await kunde.selectOption((await kunde.locator("option", { hasText: "Mietwagen Schulz" }).getAttribute("value"))!);
  await page.getByRole("button", { name: "Entwurf anlegen" }).click();
  await expect(page).toHaveURL(/\/angebote\/[\w-]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mietwagen Schulz");

  // N springt in „Position hinzufügen“, Enter legt den getippten Text als freie Position an, der Fokus geht zum Preis
  const feld = page.getByRole("combobox", { name: "Position hinzufügen" });
  // Erst wenn die Seite fertig ist, hört sie auf die Taste (unter Last kann das dauern)
  await expect(feld).toBeVisible();
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(feld).toBeFocused({ timeout: 1000 });
  }).toPass();
  await feld.fill("Probefahrt Ludwigsburg");
  await expect(page.getByRole("option", { name: "„Probefahrt Ludwigsburg“ als freie Position" })).toBeVisible();
  await feld.press("Enter");
  const preis = page.getByLabel("Preis Position 1");
  await expect(preis).toBeFocused();
  await preis.fill("120");
  await expect(page.getByText("Gesamt 120,00 €").first()).toBeVisible();
  await expect(page.locator("aside").getByText("Probefahrt Ludwigsburg")).toBeVisible();
  const gespeichert = page.getByRole("status").filter({ hasText: /^Gespeichert$/ });
  await expect(page.getByText("gerade eben")).toBeVisible();

  // Entfernen mit Rückgängig
  await page.getByRole("button", { name: "Position 1 entfernen" }).click();
  await expect(page.getByLabel("Beschreibung Position 1")).toHaveCount(0);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.getByLabel("Beschreibung Position 1")).toHaveValue("Probefahrt Ludwigsburg");
  await expect(gespeichert).toBeVisible();
  await page.waitForLoadState("networkidle");
  // Der Toast blendet nach „Rückgängig“ aus; halb durchsichtig misst axe zu wenig Kontrast
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);

  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: "e2e-ergebnis/bilder/desktop/editor.png", animations: "disabled", caret: "hide" });

  // Neu laden: der Stand ist gespeichert
  await page.reload();
  await expect(page.getByLabel("Beschreibung Position 1")).toHaveValue("Probefahrt Ludwigsburg");
  await expect(page.getByLabel("Preis Position 1")).toHaveValue("120,00");

  await page.getByRole("button", { name: "Angebot senden …" }).click();
  const sheet = page.getByRole("dialog", { name: "Angebot festschreiben und senden" });
  await expect(sheet.getByText("Danach ist das Angebot festgeschrieben")).toBeVisible();
  await sheet.getByRole("button", { name: "Nur festschreiben" }).click();
  await expect(page.getByText(/^Angebot AN-\d{4}-\d{4} festgeschrieben$/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("120,00 €");
  await expect(page).toHaveURL(/\/angebote\/[\w-]+$/);
});

test("Editor am iPhone: Leiste statt Tab-Leiste, Position im Sheet, Vorschau per Umschalter", async ({ page }, info) => {
  test.skip(info.project.name !== "handy", "Nur auf dem iPhone");
  await page.goto(`/rechnungen/${ENTWURF_ID}`);
  const leiste = page.locator("[data-editor-bar]");
  await expect(leiste).toBeVisible();
  await expect(leiste.getByRole("button", { name: "Festschreiben …" })).toBeVisible();
  await expect(page.locator("[data-tab-bar]")).toBeHidden();

  await page.getByRole("button", { name: /^Überführung/ }).first().click();
  const sheet = page.getByRole("dialog", { name: "Position 1" });
  await expect(sheet.getByLabel("Beschreibung")).toBeVisible();
  await page.screenshot({ path: "e2e-ergebnis/bilder/handy/editor-position.png", animations: "disabled", caret: "hide" });
  await sheet.getByRole("button", { name: "Fertig" }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole("button", { name: "Vorschau", exact: true }).click();
  await expect(page.locator("aside").getByText("Rechnung", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Position hinzufügen" })).toBeHidden();
  await page.screenshot({ path: "e2e-ergebnis/bilder/handy/editor-vorschau.png", animations: "disabled", caret: "hide" });
});
