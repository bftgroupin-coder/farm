import { expect, test } from "@playwright/test";
import { OWNER, freshFarmForEachFile } from "./support/farm";

freshFarmForEachFile();

/** Every link in the owner's side menu, the page heading it opens, and its tab title. */
const PAGES = [
  { link: "Dashboard", path: "/dashboard", h1: /^Good (morning|afternoon|evening)$/, title: "Dashboard" },
  { link: "Cows", path: "/cows", h1: "Cows", title: "Cows" },
  { link: "Goats", path: "/goats", h1: "Goat batches", title: "Goat batches" },
  { link: "Goat Vaccination", path: "/goats/vaccination", h1: "Goat vaccination", title: "Goat Vaccination" },
  { link: "Milk Production", path: "/milk", h1: "Milk Production", title: "Milk Production" },
  { link: "Expenses", path: "/expenses", h1: "Expenses", title: "Expenses" },
  { link: "Profit & Loss", path: "/profit", h1: "Profit & Loss", title: "Profit & Loss" },
  { link: "Staff Salary", path: "/salary", h1: "Staff salary", title: "Staff salary" },
] as const;

test.describe("Side menu", () => {
  test("shows the farm name and the signed-in owner", async ({ page }) => {
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByText("BFT Farm").filter({ visible: true })).toBeVisible();
    await expect(nav.getByText(OWNER.name)).toBeVisible();
    await expect(nav.getByText("Authority")).toBeVisible();
    // Log out is in the account menu, under the owner card.
    const account = nav.getByRole("button", { name: /account menu$/ });
    await expect(nav.getByRole("button", { name: "Log out" })).toHaveCount(0);
    await account.click();
    await expect(account).toHaveAttribute("aria-expanded", "true");
    await expect(nav.getByRole("button", { name: "Log out" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(nav.getByRole("button", { name: "Log out" })).toHaveCount(0);
    // The phone menu button is hidden on a desktop screen.
    await expect(nav.getByRole("button", { name: "Menu" })).toBeHidden();
    await expect(nav.getByRole("link")).toHaveCount(PAGES.length);
  });

  test("every link opens its page and is the only one marked current", async ({ page }) => {
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Main" });
    for (const p of PAGES) {
      await nav.getByRole("link", { name: p.link, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${p.path.replace(/\//g, "\\/")}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.h1);
      await expect(page).toHaveTitle(`${p.title} · Farm Management`);
      await expect(nav.getByRole("link", { name: p.link, exact: true })).toHaveAttribute("aria-current", "page");
      await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);
    }
  });

  for (const p of PAGES) {
    test(`opening ${p.path} directly marks "${p.link}" as current`, async ({ page }) => {
      await page.goto(p.path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.h1);
      const nav = page.getByRole("navigation", { name: "Main" });
      await expect(nav.locator('a[aria-current="page"]')).toHaveText(p.link);
    });
  }
});

test.describe("Links between pages", () => {
  test("dashboard shortcuts open Expenses, Milk, Cows and Profit & Loss", async ({ page }) => {
    const main = page.getByRole("main");
    for (const [name, path] of [
      ["Add expense", "/expenses"],
      ["Record milk", "/milk"],
      ["All cows", "/cows"],
      ["View all", "/expenses"],
      ["Open Profit & Loss", "/profit"],
    ] as const) {
      await page.goto("/dashboard");
      await main.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
  });

  test("Profit & Loss section links open the section tab", async ({ page }) => {
    await page.goto("/profit");
    await page.getByRole("main").getByRole("link", { name: "Cows", exact: true }).first().click();
    await expect(page).toHaveURL(/tab=cows/);
    await page.getByRole("link", { name: "Open Cows" }).click();
    await expect(page).toHaveURL(/\/cows$/);
  });

  test("Salary payment history links to Expenses", async ({ page }) => {
    await page.goto("/salary");
    await page.getByRole("link", { name: "Shown in Expenses as Staff wages" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
    await expect(page.getByRole("heading", { level: 1, name: "Expenses" })).toBeVisible();
  });
});
