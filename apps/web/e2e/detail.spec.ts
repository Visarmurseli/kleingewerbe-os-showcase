import { expect, type Page, test } from "@playwright/test";

/** Detailseiten (Konzept v3, C3): Rechnung mit Verlauf und Zahlung im Sheet, Kundenakte mit Kennzahlen und Reitern. */

async function oeffne(page: Page, liste: string, zeile: string) {
  await page.goto(liste);
  await page.locator("tbody tr, main li").filter({ hasText: zeile }).locator("a:visible").first().click();
  await expect(page).not.toHaveURL(liste);
}

test("Rechnung: Betrag groß, Verlauf und Zahlung erfassen im Sheet", async ({ page }, info) => {
  await oeffne(page, "/rechnungen", "Autohaus Berger GmbH");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/€$/);
  await expect(page.getByText("Überfällig").first()).toBeVisible();
  const verlauf = page.locator("section").filter({ has: page.getByRole("heading", { name: "Verlauf" }) });
  await expect(verlauf.getByText(/^Festgeschrieben als RE-/)).toBeVisible();
  await expect(verlauf.getByText("Fällig, noch nicht bezahlt")).toBeVisible();
  if (info.project.name === "desktop") {
    await expect(page.getByRole("link", { name: "Rechnung als PDF öffnen" })).toBeVisible();
  }

  await page.getByRole("button", { name: "Zahlung erfassen" }).click();
  const sheet = page.getByRole("dialog", { name: "Zahlung erfassen" });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Betrag (€)").fill("1,00");
  await sheet.getByLabel("Notiz (optional)").fill("Teilzahlung Test");
  await sheet.getByRole("button", { name: "Zahlung erfassen" }).click();
  await expect(page.getByText("Zahlung erfasst")).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(verlauf.getByText("Zahlung über 1,00 €").first()).toBeVisible();
  await expect(page.getByText(/offen \d/).first()).toBeVisible();
});

test("Rechnung: PDF und Erinnerung im Menü „…“", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Einmal reicht");
  await oeffne(page, "/rechnungen", "Autohaus Berger GmbH");
  await page.getByRole("button", { name: "Weitere Aktionen" }).click();
  await expect(page.getByRole("menuitem", { name: "PDF ansehen" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Zahlungserinnerung erstellen" }).click();
  await expect(page).toHaveURL(/#mahnwesen$/);
  await expect(page.getByRole("button", { name: "Zahlungserinnerung erstellen" })).toBeInViewport();
});

test("Kundenakte: Kennzahlen und Reiter", async ({ page }) => {
  await oeffne(page, "/kunden", "Autohaus Berger GmbH");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Autohaus Berger GmbH");
  await expect(page.getByText("Überfällig", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Rechnung schreiben" })).toBeVisible();
  const reiter = page.getByRole("navigation", { name: /^Akte / });

  await reiter.getByRole("link", { name: "Verlauf" }).click();
  await expect(page).toHaveURL(/reiter=verlauf/);
  await expect(page.getByRole("link", { name: /^Rechnung RE-\d{4}-\d+ über/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Einsatz: / }).first()).toBeVisible();

  await reiter.getByRole("link", { name: /^Dokumente/ }).click();
  await expect(page).toHaveURL(/reiter=dokumente/);
  await expect(page.getByRole("heading", { name: "Rechnungen und Angebote" })).toBeVisible();

  await reiter.getByRole("link", { name: /^Kontakte/ }).click();
  await expect(page).toHaveURL(/reiter=kontakt/);
  await expect(page.getByRole("heading", { name: "Stammdaten" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Archivieren" })).toBeVisible();
});
