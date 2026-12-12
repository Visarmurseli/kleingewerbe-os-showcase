import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Termine als Woche (Konzept v3, E3): Raster am Desktop, Wochenstreifen auf dem iPhone. */

test("Wochenraster: Termine als Blöcke, Klick in eine freie Stunde legt dort einen Termin an", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Raster nur am Desktop");
  await page.goto("/termine");
  const raster = page.locator("[data-week-grid]");
  await expect(raster.getByRole("link", { name: /Überführung BMW 320d/ })).toBeVisible();
  await expect(raster.getByRole("link", { name: /Drucker einrichten.*15:30–16:30/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText(/\d+\.(–\d+\.)? \w+/);
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);

  // Heute um 19 Uhr ist frei
  await raster.locator("[data-today]").getByRole("link", { name: /um 19 Uhr anlegen/ }).click();
  await expect(page).toHaveURL(/\/termine\/neu\?datum=\d{4}-\d{2}-\d{2}&von=19:00$/);
  await expect(page.getByLabel("Von *")).toHaveValue("19:00");
  await expect(page.getByLabel("Bis *")).toHaveValue("20:00");

  await page.goBack();
  await page.getByRole("link", { name: "Nächste Woche" }).click();
  await expect(page).toHaveURL(/woche=/);
  await expect(page.getByRole("link", { name: "Diese Woche" })).toBeVisible();
});

test("Wochenstreifen: heute gewählt, Tippen zeigt einen anderen Tag", async ({ page }, info) => {
  test.skip(info.project.name !== "handy", "Streifen auf dem iPhone");
  await page.goto("/termine");
  const streifen = page.getByRole("group", { name: "Tag wählen" });
  const heute = streifen.getByRole("button", { pressed: true });
  await expect(heute).toHaveCount(1);
  await expect(page.getByRole("heading", { name: /· heute$/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Drucker einrichten/ })).toBeVisible();
  await expect(page.locator("[data-week-grid]")).toBeHidden();

  // Ein anderer Tag dieser Woche mit Terminen (gibt es nicht, wenn heute Sonntag ist)
  const tage = streifen.getByRole("button");
  const namen = await tage.evaluateAll((els) => els.map((e) => `${e.getAttribute("aria-pressed")}|${e.textContent}`));
  const idx = namen.findIndex((n) => n.startsWith("false|") && /Termin/.test(n));
  if (idx >= 0) {
    await tage.nth(idx).click();
    await expect(tage.nth(idx)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: /· heute$/ })).toHaveCount(0);
  }
});
