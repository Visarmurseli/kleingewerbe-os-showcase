import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Navigation in 6 Bereichen (Konzept v3, B1): Seitenleiste, Icon-Leiste, Reiter, Menüs. */

test("Seitenleiste mit 6 Bereichen und Reitern", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Seitenleiste gibt es ab 1280 px");
  await page.goto("/rechnungen/abos");
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  await expect(nav.getByRole("link")).toHaveCount(6);
  await expect(nav.getByRole("link", { name: "Verkauf" })).toHaveAttribute("aria-current", "page");
  const reiter = page.getByRole("navigation", { name: "Verkauf" });
  await expect(reiter.getByRole("link")).toHaveText(["Rechnungen", "Angebote", "Abos", "Einnahmen"]);
  await expect(reiter.getByRole("link", { name: "Abos" })).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: "Erfassen" }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(6);
  await page.screenshot({ path: "e2e-ergebnis/bilder/desktop/erfassen.png", animations: "disabled", caret: "hide" });
});

test("Icon-Leiste bei 1180 px", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "nur einmal am Desktop");
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto("/ausgaben");
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  await expect(nav.getByRole("link")).toHaveCount(6);
  await expect(nav.getByRole("link", { name: /^Geld/ })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: /^Kunden/ }).hover();
  await expect(nav.getByText("Kunden", { exact: true })).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "e2e-ergebnis/bilder/desktop/icon-leiste.png", animations: "disabled", caret: "hide" });
});

test("Menü „…“ mit der Tastatur", async ({ page }) => {
  await page.goto("/buchhaltung");
  const knopf = page.getByRole("button", { name: "Weitere Aktionen" });
  await knopf.focus();
  await page.keyboard.press("Enter");
  const menue = page.getByRole("menu", { name: "Weitere Aktionen" });
  await expect(menue.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menue.getByRole("menuitem", { name: /Journal als CSV/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menue).toBeHidden();
  await expect(knopf).toBeFocused();
});

test("Tab-Leiste mit Erfassen- und Mehr-Sheet", async ({ page }, info) => {
  test.skip(info.project.name !== "handy", "Tab-Leiste gibt es unter 768 px");
  await page.goto("/rechnungen");
  const leiste = page.getByRole("navigation", { name: "Hauptnavigation" });
  await expect(leiste.getByRole("link")).toHaveText([/^Start/, "Planen", "Verkauf"]);
  await expect(leiste.getByRole("link", { name: "Verkauf" })).toHaveAttribute("aria-current", "page");

  await leiste.getByRole("button", { name: "Erfassen" }).click();
  const erfassen = page.getByRole("dialog", { name: "Erfassen" });
  // Fünf Kacheln sind Links, „Beleg fotografieren“ öffnet direkt die Kamera
  await expect(erfassen.getByRole("link")).toHaveCount(5);
  await expect(erfassen.locator('input[type=file][capture="environment"]')).toHaveCount(1);
  await expect(erfassen).toHaveCSS("translate", "0px");
  await page.screenshot({ path: "e2e-ergebnis/bilder/handy/erfassen-sheet.png", animations: "disabled", caret: "hide" });
  const { violations } = await new AxeBuilder({ page }).include("dialog[open]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(erfassen).toBeHidden();

  await leiste.getByRole("button", { name: /^Mehr/ }).click();
  const mehr = page.getByRole("dialog", { name: "Mehr" });
  await expect(mehr.getByRole("link")).toHaveText([/^Geld/, "Kunden", "Büro", "Einstellungen"]);
  await expect(mehr).toHaveCSS("translate", "0px");
  await page.screenshot({ path: "e2e-ergebnis/bilder/handy/mehr-sheet.png", animations: "disabled", caret: "hide" });
  await mehr.getByRole("link", { name: "Kunden" }).click();
  await expect(page).toHaveURL(/\/kunden$/);
  await expect(mehr).toBeHidden();
});

test("Befehlssuche und Tastenkürzel", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Tastatur am Desktop");
  await page.goto("/kunden");
  const suche = page.getByRole("dialog", { name: "Suchen" });
  const feld = suche.getByRole("combobox", { name: "Suchen oder Befehl" });
  // Die Taste wirkt erst, wenn die Seite fertig geladen ist (in der CI kann das dauern)
  await expect(async () => {
    if (!(await suche.isVisible())) await page.keyboard.press("ControlOrMeta+k"); // die Taste schaltet um
    await expect(feld).toBeFocused({ timeout: 1000 });
  }).toPass();

  await feld.fill("Berger");
  await expect(suche.getByRole("option", { name: /Rechnung für Autohaus Berger GmbH/ })).toBeVisible();
  await expect(suche.getByRole("group", { name: "Kunden" }).getByRole("option")).toHaveCount(1);
  const { violations } = await new AxeBuilder({ page }).include("dialog[open]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: "e2e-ergebnis/bilder/desktop/suche.png", animations: "disabled", caret: "hide" });

  // Betrag findet die Rechnung
  await feld.fill("249,90");
  await expect(suche.getByRole("group", { name: "Rechnungen und Angebote" }).getByRole("option")).toContainText(["RE-2026-0001"]);

  // Pfeil und Enter öffnen den Treffer
  await feld.fill("Berger");
  await expect(suche.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await feld.press("Enter");
  await expect(page).toHaveURL(/\/rechnungen\/neu\?kunde=/);
  await expect(suche).toBeHidden();

  // N: neu im aktuellen Bereich, ?: Übersicht der Kürzel
  await page.goto("/kunden");
  await page.locator("body").press("n");
  await expect(page).toHaveURL(/\/kunden\/neu$/);
  await page.locator("body").press("?");
  await expect(page.getByRole("dialog", { name: "Tastenkürzel" })).toBeVisible();
});
