import { expect, type Page, test } from "@playwright/test";

/**
 * Bewegung (Konzept v3, C4): Seitenwechsel als View Transition. Geprüft wird, welche Teile der Browser animiert,
 * nicht wie es aussieht: Nummer und Betrag wandern von der Liste in den Titel, die Markierung der Reiter gleitet,
 * Filter bewegen nichts, „Bewegung reduzieren“ lässt nur Überblenden übrig.
 */

type Wechsel = { types: string[]; parts: string[] };

async function mitschneiden(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __vt: Wechsel[] };
    w.__vt = [];
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((arg: never) => {
      const t = start(arg) as ViewTransition & { types?: Set<string> };
      const rec: Wechsel = { types: [...(t.types ?? [])], parts: [] };
      w.__vt.push(rec);
      t.ready.then(() => {
        rec.parts = document.getAnimations().map((a) => `${(a.effect as KeyframeEffect).pseudoElement} ${(a as CSSAnimation).animationName}`);
      }, () => {});
      return t;
    }) as typeof document.startViewTransition;
  });
}

/** Animierte Teile aller Wechsel mit diesem Typ, sobald der erste davon läuft */
async function teile(page: Page, type: string) {
  await page.waitForFunction((type) => (window as unknown as { __vt: Wechsel[] }).__vt.some((r) => r.types.includes(type) && r.parts.length > 0), type);
  return page.evaluate((type) => (window as unknown as { __vt: Wechsel[] }).__vt.filter((r) => r.types.includes(type)).flatMap((r) => r.parts), type);
}

const wandert = (parts: string[], name: string) => parts.some((p) => p.startsWith(`::view-transition-group(${name}`) && p.includes("group-anim"));

async function oeffneRechnung(page: Page) {
  await page.goto("/rechnungen");
  await page.waitForLoadState("networkidle");
  await page.locator("tbody tr, main li").filter({ hasText: "Autohaus Berger GmbH" }).locator("a:visible").first().click({ force: true });
  await expect(page).toHaveURL(/\/rechnungen\/[0-9a-f-]{36}$/);
}

test("Liste → Rechnung und zurück: Betrag wandert in den Titel", async ({ page }) => {
  await mitschneiden(page);
  await oeffneRechnung(page);
  const hin = await teile(page, "nav-forward");
  expect(wandert(hin, "betrag-"), hin.join("\n")).toBe(true);
  expect(hin.some((p) => p.includes(" vt-in"))).toBe(true);

  await page.getByRole("link", { name: "Rechnungen", exact: true }).first().click();
  await expect(page).toHaveURL(/\/rechnungen$/);
  expect(wandert(await teile(page, "nav-back"), "betrag-")).toBe(true);
});

test("Kundenakte: Name wandert, Reiter-Markierung gleitet", async ({ page }) => {
  await mitschneiden(page);
  await page.goto("/kunden");
  await page.waitForLoadState("networkidle");
  await page.locator("tbody tr, main li").filter({ hasText: "Autohaus Berger GmbH" }).locator("a:visible").first().click({ force: true });
  await expect(page).toHaveURL(/\/kunden\/[0-9a-f-]{36}$/);
  expect(wandert(await teile(page, "nav-forward"), "kunde-")).toBe(true);

  await page.getByRole("link", { name: "Verlauf" }).click();
  await expect(page).toHaveURL(/reiter=verlauf/);
  expect(wandert(await teile(page, "tab"), "reiter-akte")).toBe(true);
});

test("Filter bewegen nichts", async ({ page }) => {
  await mitschneiden(page);
  await page.goto("/rechnungen");
  await page.waitForLoadState("networkidle");
  const vorher = await page.evaluate(() => (window as unknown as { __vt: Wechsel[] }).__vt.length);
  await page.getByRole("link", { name: /^Alle/ }).click();
  await expect(page).toHaveURL(/status=alle/);
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => (window as unknown as { __vt: Wechsel[] }).__vt.length)).toBe(vorher);
});

test("Bewegung reduzieren: nichts wandert, Inhalt blendet nur über", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mitschneiden(page);
  await oeffneRechnung(page);
  const hin = await teile(page, "nav-forward");
  expect(wandert(hin, "betrag-"), hin.join("\n")).toBe(false);
  expect(hin.some((p) => p.includes(" vt-in"))).toBe(true);
});
