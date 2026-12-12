import { expect, test as setup } from "@playwright/test";
import { DEMO } from "./konto";

// Einmal anmelden und die Sitzung für alle Tests speichern (Better Auth begrenzt Anmeldungen je Minute).
setup("anmelden", async ({ page }) => {
  await page.goto("/anmelden");
  await page.getByLabel("E-Mail").fill(DEMO.email);
  await page.getByLabel("Passwort").fill(DEMO.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).not.toHaveURL(/\/anmelden/);
  await page.context().storageState({ path: "e2e-ergebnis/anmeldung.json" });
});
