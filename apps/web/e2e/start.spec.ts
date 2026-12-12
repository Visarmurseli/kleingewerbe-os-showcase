import { expect, type Locator, test } from "@playwright/test";

/** Startseite mit Eingang (Konzept v3, C1): eine Liste nach Dringlichkeit, Später und Erledigt mit Rückgängig. */

const aktiv = (eingang: Locator) => eingang.getByRole("group").getByRole("listitem");

test("Eingang: Später und Erledigt mit Rückgängig", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Später und Erledigt erscheinen beim Darüberfahren mit der Maus");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Guten (Morgen|Tag|Abend)/);
  const eingang = page.getByRole("region", { name: "Eingang" });
  const zeile = eingang.getByRole("group", { name: "Überfällig" }).getByRole("listitem").filter({ hasText: "Autohaus Berger GmbH" });
  await expect(zeile).toBeVisible();

  await zeile.hover();
  await zeile.getByRole("button", { name: /^Später:/ }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(4);
  await page.screenshot({ path: "e2e-ergebnis/bilder/desktop/start-spaeter.png", animations: "disabled", caret: "hide" });
  await page.getByRole("menuitem", { name: /^Morgen/ }).click();
  await expect(page.getByText("Auf morgen verschoben")).toBeVisible();
  await expect(zeile).toHaveCount(0);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(zeile).toBeVisible();

  const ohneBeleg = aktiv(eingang).filter({ hasText: "ohne Beleg" });
  await ohneBeleg.hover();
  await ohneBeleg.getByRole("button", { name: /^Erledigt:/ }).click();
  await expect(page.getByText("Als erledigt markiert")).toBeVisible();
  await expect(ohneBeleg).toHaveCount(0);

  // Bleibt nach dem Neuladen weg und lässt sich unter „ausgeblendet“ zurückholen. Der Toast kommt sofort,
  // gespeichert ist erst nach der Server-Action: vorher neu laden bräche sie ab.
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(aktiv(eingang).first()).toBeVisible();
  await expect(ohneBeleg).toHaveCount(0);
  await eingang.getByText(/\d+ ausgeblendet/).click();
  await eingang.getByRole("button", { name: /^Wieder zeigen: .*ohne Beleg/ }).click();
  await expect(ohneBeleg).toBeVisible();
});

test("Eingang am iPhone: Wischen zeigt Später und Erledigt", async ({ page }, info) => {
  test.skip(info.project.name !== "handy", "Wischen nur mit dem Finger");
  await page.goto("/");
  const eingang = page.getByRole("region", { name: "Eingang" });
  const zeile = aktiv(eingang).filter({ hasText: "Rechnungsentwurf" });
  const inhalt = zeile.locator(".group\\/row");
  const box = (await inhalt.boundingBox())!;
  const y = box.y + box.height / 2;
  const start = box.x + box.width - 20;
  const ev = (x: number) => ({ pointerType: "touch", pointerId: 7, isPrimary: true, clientX: x, clientY: y });
  await inhalt.dispatchEvent("pointerdown", ev(start));
  for (const dx of [12, 40, 90, 140, 170]) await inhalt.dispatchEvent("pointermove", ev(start - dx));
  await inhalt.dispatchEvent("pointerup", ev(start - 170));

  const erledigt = zeile.getByRole("button", { name: /^Erledigt:/ });
  await expect(erledigt).toBeInViewport();
  await page.screenshot({ path: "e2e-ergebnis/bilder/handy/start-wischen.png", animations: "disabled", caret: "hide" });
  await erledigt.click();
  await expect(page.getByText("Als erledigt markiert")).toBeVisible();
  await expect(zeile).toHaveCount(0);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(zeile).toBeVisible();
});
