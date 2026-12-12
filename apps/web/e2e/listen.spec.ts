import { expect, test } from "@playwright/test";

/** Listen (Konzept v3, C2): Tabelle mit Sortierung am Desktop, Liste auf dem iPhone, Filter mit Zählern. */

test("Rechnungen: Filter mit Zählern und Sortieren per Spaltenkopf", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Die Tabelle erscheint erst ab 1024 px");
  await page.goto("/rechnungen?status=alle");
  const filter = page.getByRole("navigation", { name: "Rechnungen filtern" });
  await expect(filter.getByRole("link", { name: /^Offen \d+$/ })).toBeVisible();
  await expect(filter.getByRole("link", { name: "Alle" })).toHaveAttribute("aria-current", "page");

  const tabelle = page.getByRole("table", { name: "Rechnungen" });
  await expect(tabelle.getByRole("columnheader", { name: "Datum" })).toHaveAttribute("aria-sort", "descending");
  await tabelle.getByRole("link", { name: "Betrag" }).click();
  await expect(page).toHaveURL(/sort=-betrag/);
  await expect(tabelle.getByRole("columnheader", { name: "Betrag" })).toHaveAttribute("aria-sort", "descending");
  const betraege = async () => (await tabelle.locator("tbody tr td:last-child").allTextContents()).map((t) => Number(t.replace(/[^\d,-]/g, "").replace(",", ".")));
  const ab = await betraege();
  expect(ab).toEqual([...ab].sort((a, b) => b - a));

  await tabelle.getByRole("link", { name: "Betrag" }).click();
  await expect(page).toHaveURL(/sort=betrag/);
  await expect(tabelle.getByRole("columnheader", { name: "Betrag" })).toHaveAttribute("aria-sort", "ascending");
  const auf = await betraege();
  expect(auf).toEqual([...auf].sort((a, b) => a - b));

  // Der Filter behält die Sortierung; die ganze Zeile öffnet die Rechnung.
  await filter.getByRole("link", { name: /^Offen/ }).click();
  await expect(page).toHaveURL(/\/rechnungen\?sort=betrag$/);
  // Klick auf den Kundennamen, nicht auf den Link: der Link der Zeile liegt über allen Zellen.
  await tabelle.getByRole("row").filter({ hasText: "Autohaus Berger GmbH" }).getByRole("cell").nth(1).click({ force: true });
  await expect(page).toHaveURL(/\/rechnungen\/[\w-]+$/);
});

test("Kunden und Ausgaben: jede Spalte sortiert, fehlender Beleg führt zum Beleg-Feld", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Die Tabelle erscheint erst ab 1024 px");
  for (const spalte of ["Name", "Nummer", "Ort", "Offen"]) {
    await page.goto("/kunden");
    await page.getByRole("table").getByRole("link", { name: spalte, exact: true }).click();
    await expect(page.getByRole("columnheader", { name: spalte })).toHaveAttribute("aria-sort", /ascending|descending/);
    await expect(page.getByRole("table").getByRole("row")).toHaveCount(4);
  }
  for (const spalte of ["Händler", "Kategorie", "Betrag"]) {
    await page.goto("/ausgaben");
    await page.getByRole("table").getByRole("link", { name: spalte, exact: true }).click();
    await expect(page.getByRole("columnheader", { name: spalte })).toHaveAttribute("aria-sort", /ascending|descending/);
  }
  await page.getByRole("row").filter({ hasText: "Telekom" }).getByRole("link", { name: "Beleg anhängen" }).click();
  await expect(page).toHaveURL(/\/ausgaben\/[\w-]+#beleg$/);
  await expect(page.locator("#beleg")).toBeInViewport();
});

test("iPhone: Liste statt Tabelle, Filter in einer Zeile", async ({ page }, info) => {
  test.skip(info.project.name !== "handy", "Nur auf dem iPhone");
  await page.goto("/rechnungen?status=alle");
  await expect(page.getByRole("table")).toBeHidden();
  const zeile = page.getByRole("listitem").filter({ hasText: "Autohaus Berger GmbH" }).first();
  await expect(zeile).toBeVisible();
  const filter = page.getByRole("navigation", { name: "Rechnungen filtern" });
  const hoehe = (await filter.boundingBox())!.height;
  expect(hoehe).toBeLessThan(50);
  await zeile.getByRole("link").click();
  await expect(page).toHaveURL(/\/rechnungen\/[\w-]+$/);
});
