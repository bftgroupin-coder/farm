import { copyFileSync, existsSync } from "node:fs";
import { expect, test as setup } from "@playwright/test";
import { logIn } from "./support/farm";
import { FARM_FILE, OWNER_STATE, PRISTINE_FILE } from "./support/paths";

/**
 * Runs once before the tests: the first page load makes the server seed the
 * demo farm into the throwaway data folder. We keep a copy so every spec can
 * start from it, then sign in as the owner and save the cookie for the tests.
 */
setup("seed the demo farm and sign in as the owner", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();

  // If this file never appears, the server is not using the test data folder
  // (for example it is reading MongoDB). Stop before any test changes data.
  await expect.poll(() => existsSync(FARM_FILE), { message: `test farm file ${FARM_FILE}` }).toBe(true);
  copyFileSync(FARM_FILE, PRISTINE_FILE);

  await logIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.context().storageState({ path: OWNER_STATE });
});
