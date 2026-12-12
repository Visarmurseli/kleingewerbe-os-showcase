import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Monatsabschluss (Konzept v3, D4): fünf Schritte, nur Offenes, sichere Bank-Vorschläge in einem Klick. */

const AXE = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

test("Monatsabschluss: Schritt für Schritt, Vorschläge gesammelt übernehmen, abschließen", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ändert Daten, deshalb nur einmal");
  // Ohne Angabe beginnt er beim ersten Schritt, in dem etwas offen ist: Belege
  await page.goto("/buchhaltung/monatsabschluss");
  const schritte = page.getByRole("navigation", { name: "Schritte" });
  await expect(schritte).toContainText("Schritt 1 von 5");
  const belege = page.getByRole("region", { name: /ohne Beleg$/ });
  await expect(belege.getByRole("listitem").filter({ hasText: "Shell" }).getByRole("link", { name: "Beleg anhängen" })).toBeVisible();

  // Kontoumsätze: oben die sicheren Vorschläge, darunter was einzeln bleibt
  await page.getByRole("link", { name: "Weiter" }).click();
  await expect(schritte).toContainText("Schritt 2 von 5");
  const vorschlaege = page.getByRole("region", { name: "Vorschläge" });
  await expect(vorschlaege.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("listitem").filter({ hasText: "Amazon EU" }).getByRole("link", { name: "Zuordnen" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).withTags(AXE).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await vorschlaege.getByRole("button", { name: "2 Vorschläge übernehmen" }).click();
  await expect(page.getByText("2 Umsätze zugeordnet")).toBeVisible();
  await expect(vorschlaege).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Amazon EU" })).toBeVisible();

  // Zusammenfassung und abschließen (danach wieder öffnen, damit die übrigen Tests den Monat offen sehen)
  await schritte.getByRole("link", { name: /^Schritt 5: Rücklage/ }).click();
  const summe = page.getByRole("region", { name: "Zusammenfassung" });
  await expect(summe.getByText("Gewinn", { exact: true })).toBeVisible();
  await expect(summe.getByText(/^Rücklage für \d{4} bis Ende/)).toBeVisible();
  await page.getByRole("button", { name: "Trotzdem abschließen" }).click();
  await expect(page.getByText(/ist abgeschlossen$/)).toBeVisible();
  await expect(page.getByText(/^Abgeschlossen am/)).toBeVisible();
  await page.getByRole("button", { name: "Wieder öffnen" }).click();
  await expect(page.getByRole("button", { name: "Trotzdem abschließen" })).toBeVisible();
});
