import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { ENTWURF_ID } from "./konto";

/** Die zwölf wichtigsten Seiten aus Konzept v3 und die Musterseite mit allen Bausteinen. */
const SEITEN: [name: string, pfad: string][] = [
  ["start", "/"],
  ["heute", "/heute"],
  ["termine", "/termine"],
  ["einsaetze", "/einsaetze"],
  ["rechnungen", "/rechnungen"],
  ["rechnung-entwurf", `/rechnungen/${ENTWURF_ID}`],
  ["kunden", "/kunden"],
  ["einnahmen", "/einnahmen"],
  ["ausgaben", "/ausgaben"],
  ["buchhaltung", "/buchhaltung"],
  ["einstellungen", "/einstellungen"],
  ["einstellungen-steuer", "/einstellungen/steuer"],
  ["muster", "/muster"],
];

/** WCAG 2.2 A und AA. Fehler der Stufen „serious“ und „critical“ lassen den Test scheitern. */
async function pruefen(page: Page, name: string, projekt: string) {
  await page.screenshot({ path: `e2e-ergebnis/bilder/${projekt}/${name}.png`, fullPage: true, animations: "disabled", caret: "hide" });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const schwer = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 5).map((n) => `  ${n.target.join(" ")}\n    ${n.failureSummary?.replace(/\n/g, "\n    ")}`).join("\n")}`);
  expect(schwer, `axe auf ${name}`).toEqual([]);
}

for (const [name, pfad] of SEITEN) {
  test(name, async ({ page }, info) => {
    const antwort = await page.goto(pfad);
    expect(antwort?.status(), `${pfad} antwortet`).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    await pruefen(page, name, info.project.name);
  });
}

/** Detailseiten, erreicht über ihre Liste (die Ids der Demo-Daten sind zufällig). */
const DETAILS: [name: string, liste: string, zeile: string][] = [
  ["rechnung", "/rechnungen", "Autohaus Berger GmbH"],
  ["kunde", "/kunden", "Autohaus Berger GmbH"],
];

for (const [name, liste, zeile] of DETAILS) {
  test(name, async ({ page }, info) => {
    await page.goto(liste);
    await page.locator("tbody tr, main li").filter({ hasText: zeile }).locator("a:visible").first().click();
    await expect(page).not.toHaveURL(liste);
    await expect(page.locator("h1").first()).toBeVisible();
    await pruefen(page, name, info.project.name);
  });
}

test.describe("abgemeldet", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("anmelden", async ({ page }, info) => {
    await page.goto("/anmelden");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await pruefen(page, "anmelden", info.project.name);
  });
});
