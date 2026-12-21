import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, freshFarmForEachFile } from "./support/farm";

/*
 * Runs in the "mobile" project (Pixel 7, touch). Farm owners use the app on
 * phones in the shed: every page must fit the screen with no sideways scroll,
 * and the menu folds into a top bar with a Menu button.
 */

freshFarmForEachFile();

const PAGES = [
  { path: "/dashboard", h1: /^Good (morning|afternoon|evening)$/ },
  { path: "/cows", h1: "Cows" },
  { path: "/goats", h1: "Goat batches" },
  { path: "/goats/vaccination", h1: "Goat vaccination" },
  { path: "/milk", h1: "Milk Production" },
  { path: "/expenses", h1: "Expenses" },
  { path: "/profit", h1: "Profit & Loss" },
  { path: "/salary", h1: "Staff salary" },
] as const;

const PUBLIC_PAGES = [
  { path: "/", h2: "Log in" },
  { path: "/forgot-password", h2: "Reset password" },
] as const;

async function open(page: Page, path: string, h1: string | RegExp) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
  // Wait for streamed sections to settle before measuring.
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

for (const width of [412, 360]) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height: 860 } });

    for (const p of PAGES) {
      test(`${p.path} fits the screen`, async ({ page }) => {
        await open(page, p.path, p.h1);
        await expectNoSidewaysScroll(page);
      });
    }

    for (const p of PUBLIC_PAGES) {
      test(`${p.path} fits the screen when signed out`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width, height: 860 }, storageState: { cookies: [], origins: [] } });
        const page = await context.newPage();
        await page.goto(p.path);
        await expect(page.getByRole("heading", { level: 2, name: p.h2 })).toBeVisible();
        await expectNoSidewaysScroll(page);
        await context.close();
      });
    }
  });
}

test.describe("Phone menu", () => {
  test("Menu opens and closes the links", async ({ page }) => {
    await open(page, "/dashboard", PAGES[0].h1);
    const nav = page.getByRole("navigation", { name: "Main" });
    const button = nav.getByRole("button", { name: "Menu" });
    const cows = nav.getByRole("link", { name: "Cows", exact: true });

    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(cows).toBeHidden();

    await button.click();
    const close = nav.getByRole("button", { name: "Close" });
    await expect(close).toHaveAttribute("aria-expanded", "true");
    await expect(cows).toBeVisible();
    await nav.getByRole("button", { name: /account menu$/ }).click();
    await expect(nav.getByRole("button", { name: "Log out" })).toBeVisible();
    await expectNoSidewaysScroll(page);

    await close.click();
    await expect(nav.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
    await expect(cows).toBeHidden();
  });

  test("Escape closes the menu", async ({ page }) => {
    await open(page, "/milk", "Milk Production");
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("button", { name: "Menu" }).click();
    await expect(nav.getByRole("link", { name: "Expenses" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(nav.getByRole("link", { name: "Expenses" })).toBeHidden();
    await expect(nav.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
  });

  test("tapping a link opens the page and closes the menu", async ({ page }) => {
    await open(page, "/dashboard", PAGES[0].h1);
    const nav = page.getByRole("navigation", { name: "Main" });
    for (const [link, path, h1] of [
      ["Cows", "/cows", "Cows"],
      ["Staff Salary", "/salary", "Staff salary"],
      ["Goat Vaccination", "/goats/vaccination", "Goat vaccination"],
    ] as const) {
      await nav.getByRole("button", { name: "Menu" }).tap();
      await nav.getByRole("link", { name: link, exact: true }).tap();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
      await expect(nav.getByRole("link", { name: link, exact: true })).toBeHidden();
      await expect(nav.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
    }
  });

  test("the menu marks the current page", async ({ page }) => {
    await open(page, "/profit", "Profit & Loss");
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("button", { name: "Menu" }).click();
    await expect(nav.getByRole("link", { name: "Profit & Loss" })).toHaveAttribute("aria-current", "page");
  });

  test("Menu slides a side drawer in from the right, over the page", async ({ page }) => {
    await open(page, "/cows", "Cows");
    const h1 = page.getByRole("heading", { level: 1 });
    const before = (await h1.boundingBox())!;
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("button", { name: "Menu" }).click();

    const drawer = page.locator("#main-menu");
    await expect(drawer).toBeVisible();
    await expect(async () => {
      const box = (await drawer.boundingBox())!;
      expect(box.x + box.width).toBe(page.viewportSize()!.width);
      expect(box.y).toBe(0);
      expect(box.height).toBe(page.viewportSize()!.height);
      expect(box.width).toBeLessThan(page.viewportSize()!.width);
    }).toPass();
    // The page stays where it was (the drawer floats over it) and can't scroll behind it.
    expect((await h1.boundingBox())!.y).toBe(before.y);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe("hidden");
    await expect(nav.getByRole("button", { name: "Close" })).toBeFocused();
  });

  test("tapping the dimmed page closes the drawer and focus returns to Menu", async ({ page }) => {
    await open(page, "/dashboard", PAGES[0].h1);
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("button", { name: "Menu" }).click();
    await expect(nav.getByRole("link", { name: "Cows", exact: true })).toBeVisible();

    const { height } = page.viewportSize()!;
    await page.mouse.click(10, height / 2);
    await expect(nav.getByRole("link", { name: "Cows", exact: true })).toBeHidden();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(nav.getByRole("button", { name: "Menu" })).toBeFocused();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe("hidden");
  });

  test("menu links and the Menu button are big enough to tap", async ({ page }) => {
    await open(page, "/dashboard", PAGES[0].h1);
    const nav = page.getByRole("navigation", { name: "Main" });
    const button = nav.getByRole("button", { name: "Menu" });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await button.click();
    for (const link of await nav.getByRole("link").all()) {
      expect((await link.boundingBox())!.height, await link.innerText()).toBeGreaterThanOrEqual(44);
    }
  });
});
