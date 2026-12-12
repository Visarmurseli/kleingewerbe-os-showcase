import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Belege (Konzept v3, D2): Belegeingang zweispaltig mit Tasten, Kamera-Erfassen mit großem Bild und „erkannt“. */

const AXE = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const BELEG = new URL("./beleg-tankstelle.png", import.meta.url).pathname;

test("Belegeingang: links Liste, rechts Beleg mit erkannten Feldern; ↓ Entf Enter", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Tasten und zweispaltige Ansicht am PC; ändert Daten, deshalb nur einmal");
  await page.goto("/ausgaben/eingang");
  const liste = page.getByRole("list", { name: "Belege" });
  const beleg = page.getByRole("region", { name: "Beleg" });
  await expect(liste.getByRole("link")).toHaveCount(2);
  // Der neueste steht gewählt rechts: Kassenbon mit Foto, Felder aus der Erkennung
  await expect(liste.getByRole("link", { name: /Mein iPhone/ })).toHaveAttribute("aria-current", "true");
  await expect(beleg.getByRole("heading", { name: "Tankbeleg" })).toBeVisible();
  await expect(beleg.getByRole("img", { name: "Anhang IMG_2231.png" })).toBeVisible();
  await expect(beleg.getByLabel(/^Betrag/)).toHaveValue("62,40");
  await expect(beleg.getByText("erkannt").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).withTags(AXE).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);

  // ↓ wechselt zum nächsten, Entf verwirft ihn
  // Wie im Mailprogramm: in die Liste klicken, dann mit den Pfeilen weiter
  await liste.getByRole("link", { name: /Mein iPhone/ }).click();
  await page.keyboard.press("ArrowDown");
  await expect(beleg.getByRole("heading", { name: "Ihre Rechnung 2026-4711" })).toBeVisible();
  await expect(beleg.getByText("E-Rechnung", { exact: true })).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(page.getByText(/^Verworfen\./)).toBeVisible();
  await expect(liste.getByRole("link")).toHaveCount(1);

  // Zurückholen unter „Verworfen“
  await page.getByRole("link", { name: "Verworfen" }).click();
  await page.getByRole("button", { name: "Zurückholen" }).click();
  await page.getByRole("link", { name: "Neu", exact: true }).click();
  await expect(liste.getByRole("link")).toHaveCount(2);

  // Enter übernimmt den gewählten Beleg als Ausgabe
  await expect(beleg.getByRole("heading", { name: "Tankbeleg" })).toBeVisible();
  await expect(beleg.getByLabel(/^Kategorie/)).not.toHaveValue("");
  await beleg.getByRole("heading", { name: "Tankbeleg" }).click();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Ausgabe erfasst")).toBeVisible();
  await expect(liste.getByRole("link")).toHaveCount(1);
  await expect(beleg.getByRole("heading", { name: "Ihre Rechnung 2026-4711" })).toBeVisible();
});

test("Beleg fotografieren: Kachel öffnet die Kamera, danach großes Bild, Felder erkannt, Speichern unten", async ({ page }, info) => {
  test.skip(info.project.name !== "handy", "Kamera-Kachel gibt es nur in der Tab-Leiste");
  await page.goto("/");
  await page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("button", { name: "Erfassen" }).click();
  const kamera = page.getByRole("dialog", { name: "Erfassen" }).locator('input[type=file][capture="environment"]');
  await expect(kamera).toHaveAttribute("accept", "image/*");
  // Foto „aufnehmen“: die Kachel reicht es an die Erfassen-Seite weiter
  await kamera.setInputFiles(BELEG);
  await expect(page).toHaveURL(/\/ausgaben\/neu\?foto=1$/);
  await expect(page.getByRole("img", { name: "Gewählter Beleg" })).toBeVisible();
  // Lokale Texterkennung füllt den Betrag, das Feld trägt „erkannt“
  await expect(page.getByLabel(/^Betrag/)).toHaveValue("62,40", { timeout: 30_000 });
  await expect(page.getByText("erkannt").first()).toBeVisible();
  const speichern = page.getByRole("button", { name: "Speichern", exact: true });
  await expect(speichern).toBeInViewport();
  await page.screenshot({ path: "e2e-ergebnis/bilder/handy/beleg-foto.png", animations: "disabled", caret: "hide" });
  const { violations } = await new AxeBuilder({ page }).withTags(AXE).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});
