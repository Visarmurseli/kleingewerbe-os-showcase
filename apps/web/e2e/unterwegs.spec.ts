import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

/** Unterwegs (Konzept v3, D3): Heute als Zeitachse, Übergabeprotokoll als Schrittfolge mit „Weiter“. */

const AXE = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function sign(page: Page, canvas: Locator) {
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 30, { steps: 5 });
  await page.mouse.move(box.x + 140, box.y + box.height - 30, { steps: 5 });
  await page.mouse.up();
}

test("Heute: Zeitachse, Abholung Schritt für Schritt protokollieren, danach nur noch das Ziel", async ({ page }, info) => {
  test.skip(info.project.name !== "handy", "Unterwegs-Ablauf auf dem iPhone; ändert Daten, deshalb nur einmal");
  await page.goto("/heute");
  const plan = page.getByRole("list", { name: "Tagesplan" });
  await expect(plan.locator(":scope > li")).toHaveCount(3);
  // Erledigtes ist eine Zeile, die sich aufklappen lässt
  const erledigt = plan.locator("details").filter({ hasText: "Fahrzeugpapiere abholen" });
  await expect(erledigt).not.toHaveAttribute("open");
  await expect(plan.getByText("Als Nächstes")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).withTags(AXE).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);

  await page.getByRole("button", { name: "Abholung protokollieren" }).click();
  await expect(page.getByRole("heading", { name: "Protokoll Abholung" })).toBeVisible();
  const schritt = page.getByRole("navigation", { name: "Schritte" });
  const weiter = page.getByRole("button", { name: "Weiter" });

  // 1 Fahrzeug: Kennzeichen kommt aus dem Einsatz
  await expect(schritt).toContainText("Schritt 1 von 5");
  await expect(page.getByLabel("Kennzeichen")).toHaveValue("LB-AB 123");
  await page.getByLabel("Marke und Modell").fill("BMW 320d Touring");
  await expect(weiter).toBeInViewport();
  await weiter.click();

  // 2 km-Stand; Enter im Feld geht wie „Weiter“ (der Tank fehlt erst beim Abschluss)
  await expect(schritt).toContainText("Schritt 2 von 5");
  await page.getByRole("radio", { name: "3/4" }).check({ force: true });
  await page.getByRole("textbox", { name: "km-Stand" }).fill("48210");
  await page.getByRole("textbox", { name: "km-Stand" }).press("Enter");

  // 3 Schäden, 4 Fotos
  await expect(schritt).toContainText("Schritt 3 von 5");
  await page.getByRole("radio", { name: "Keine sichtbaren Schäden" }).check({ force: true });
  await weiter.click();
  await expect(schritt).toContainText("Schritt 4 von 5");
  await weiter.click();

  // 5 Unterschriften: ohne Unterschrift bleibt der Schritt mit Hinweis stehen
  await expect(schritt).toContainText("Schritt 5 von 5");
  await page.getByRole("button", { name: "Protokoll abschließen" }).click();
  await expect(page.getByText("Name fehlt.")).toBeVisible();
  await expect(schritt).toContainText("Schritt 5 von 5");
  // Zurück per Balken und wieder vor: die Angaben sind gespeichert
  await schritt.getByRole("button", { name: /^Schritt 1: Fahrzeug/ }).click();
  await expect(page.getByLabel("Marke und Modell")).toHaveValue("BMW 320d Touring");
  await schritt.getByRole("button", { name: /^Schritt 5: Unterschriften/ }).click();

  await page.getByLabel("Übergeben von").fill("Jonas Berger");
  await sign(page, page.getByRole("img", { name: /^Unterschrift: hier/ }).first());
  await sign(page, page.getByRole("img", { name: /^Unterschrift: hier/ }).last());
  await page.getByRole("button", { name: "Protokoll abschließen" }).click();
  await expect(page.getByText(/^Protokoll abgeschlossen\./)).toBeVisible();
  await expect(page.getByText("48.210 km")).toBeVisible();

  // Abgeholt: Heute zeigt nur noch das Ziel und als Nächstes die Übergabe
  await page.goto("/heute");
  const karte = plan.locator(":scope > li").filter({ hasText: "Überführung BMW 320d" });
  await expect(karte.getByText("Ziel", { exact: true })).toBeVisible();
  await expect(karte.getByText("Abholung", { exact: true })).toHaveCount(0);
  await expect(karte.getByRole("button", { name: "Übergabe protokollieren" })).toBeVisible();
});
