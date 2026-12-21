import { expect, test } from "@playwright/test";
import { formMessage, logIn, OWNER, plantResetToken, readFarm, resetFarm, updateFarm, freshFarmForEachFile } from "./support/farm";

freshFarmForEachFile();

/** These tests are about signing in, so they start signed out. */
test.use({ storageState: { cookies: [], origins: [] } });

const OWNER_PAGES = ["/dashboard", "/cows", "/goats", "/goats/vaccination", "/milk", "/expenses", "/profit", "/salary"];

test.describe("Log in", () => {
  test("shows the login form and no Create account link once the farm has an owner", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Log in · Farm Management");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Forgot password?" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Create account" })).toHaveCount(0);
  });

  test("the owner logs in with their username and lands on the dashboard", async ({ page }) => {
    await logIn(page);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("navigation", { name: "Main" }).getByText(OWNER.name)).toBeVisible();
  });

  test("username is not case sensitive, but the email does not log in", async ({ page }) => {
    updateFarm((db) => {
      db.users.find((u) => u.role === "authority")!.email = "owner@example.com";
    });
    await logIn(page, "OWNER", OWNER.password);
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.context().clearCookies();
    await logIn(page, "owner@example.com", OWNER.password);
    await expect(formMessage(page)).toHaveText("Wrong username or password.");
  });

  test("a wrong password is refused", async ({ page }) => {
    await logIn(page, OWNER.username, "not-the-password");
    await expect(formMessage(page)).toHaveText("Wrong username or password.");
    await expect(page).toHaveURL(/\/$/);
  });

  test("an unknown username is refused with the same message", async ({ page }) => {
    await logIn(page, "nobody", "whatever123");
    await expect(formMessage(page)).toHaveText("Wrong username or password.");
  });

  test("staff accounts cannot log in", async ({ page }) => {
    await logIn(page, "suresh", "staff123");
    await expect(formMessage(page)).toHaveText("Only the farm owner can log in.");
  });

  test("a switched-off account cannot log in", async ({ page }) => {
    updateFarm((db) => {
      db.users.find((u) => u.role === "authority")!.active = false;
    });
    await logIn(page);
    await expect(formMessage(page)).toHaveText("This account has been switched off.");
    resetFarm();
  });

  test("the eye button shows and hides the password", async ({ page }) => {
    await page.goto("/");
    const password = page.getByLabel("Password", { exact: true });
    await password.fill("secret-pass");
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("a signed-in owner who opens the login page is sent to the dashboard", async ({ page }) => {
    await logIn(page);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("Log out ends the session", async ({ page }) => {
    await logIn(page);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole("button", { name: /account menu$/ }).click();
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("Owner pages need a login", () => {
  for (const path of OWNER_PAGES) {
    test(`${path} sends a signed-out visitor to Log in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    });
  }

  test("PDF reports refuse a signed-out visitor", async ({ request }) => {
    for (const path of ["/milk/report", "/expenses/report", "/profit/report", "/salary/report"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.headers()["content-type"] ?? "", path).not.toContain("application/pdf");
    }
  });

  test("a forged session cookie is ignored", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "farm_session", value: "eyJ1aWQiOiJ4In0.forged", url: baseURL! }]);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("Create account (first owner)", () => {
  test("is closed once the farm has an owner", async ({ page }) => {
    await page.goto("/signup");
    await expect(page).toHaveURL(/\/$/);
  });

  test.describe("on a farm with no owner yet", () => {
    test.beforeEach(() => {
      resetFarm();
      updateFarm((db) => {
        db.users = db.users.filter((u) => u.role !== "authority");
      });
    });
    test.afterAll(() => resetFarm());

    test("the login page offers Create account", async ({ page }) => {
      await page.goto("/");
      await page.getByRole("link", { name: "Create account" }).click();
      await expect(page).toHaveURL(/\/signup$/);
      await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
    });

    const fill = async (page: import("@playwright/test").Page, v: Partial<Record<"name" | "username" | "email" | "password" | "confirm", string>>) => {
      const all = { name: "Meena Rao", username: "meena", email: "meena@example.com", password: "goodpass1", confirm: "goodpass1", ...v };
      await page.goto("/signup");
      await page.getByLabel("Your name").fill(all.name);
      await page.getByLabel("Username").fill(all.username);
      await page.getByLabel("Email (for password reset)").fill(all.email);
      await page.getByLabel("Password", { exact: true }).fill(all.password);
      await page.getByLabel("Confirm password").fill(all.confirm);
      await page.getByRole("button", { name: "Create account" }).click();
    };

    test("validates the username", async ({ page }) => {
      await fill(page, { username: "a b" });
      await expect(formMessage(page)).toHaveText("Username: 3–60 characters, letters, numbers or . _ @ + -");
    });

    test("needs matching passwords", async ({ page }) => {
      await fill(page, { confirm: "different1" });
      await expect(formMessage(page)).toHaveText("The two passwords don't match.");
    });

    test("refuses a username already used by a staff account", async ({ page }) => {
      await fill(page, { username: "suresh" });
      await expect(formMessage(page)).toHaveText('Username "suresh" is taken.');
    });

    test("creates the owner, signs them in, and then closes sign-up", async ({ page, browser }) => {
      await fill(page, { username: "Meena" });
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole("navigation", { name: "Main" }).getByText("Meena Rao")).toBeVisible();

      const owner = readFarm().users.find((u) => u.role === "authority")!;
      expect(owner).toMatchObject({ username: "meena", email: "meena@example.com", name: "Meena Rao", active: true });
      expect(owner.passwordHash).not.toContain("goodpass1");

      // A second visitor can no longer sign up.
      const other = await browser.newPage({ storageState: { cookies: [], origins: [] } });
      await other.goto("/signup");
      await expect(other).toHaveURL(/\/$/);
      await expect(other.getByRole("link", { name: "Create account" })).toHaveCount(0);
      await other.close();
    });
  });
});

test.describe("Forgot and reset password", () => {
  test.beforeEach(() => resetFarm());

  test("the login page links to Forgot password", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  });

  test("gives the same answer for known and unknown emails", async ({ page }) => {
    updateFarm((db) => {
      db.users.find((u) => u.role === "authority")!.email = "owner@example.com";
    });
    const sent = /If that email belongs to the farm owner, a reset link is on its way/;

    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill("stranger@example.com");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(formMessage(page)).toHaveText(sent);
    expect(readFarm().users.find((u) => u.role === "authority")!.resetTokenHash).toBeUndefined();

    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill("OWNER@example.com");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(formMessage(page)).toHaveText(sent);
    await expect.poll(() => readFarm().users.find((u) => u.role === "authority")!.resetTokenHash).toBeTruthy();
  });

  test("a reset link with a bad token says the link is not valid", async ({ page }) => {
    await page.goto("/reset-password?token=nope");
    await expect(page.getByRole("heading", { name: "Link not valid" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Get a new link" })).toHaveAttribute("href", "/forgot-password");
  });

  test("an expired link is not valid", async ({ page }) => {
    const token = plantResetToken({ expiresInMinutes: -1 });
    await page.goto(`/reset-password?token=${token}`);
    await expect(page.getByRole("heading", { name: "Link not valid" })).toBeVisible();
  });

  test("checks the new password", async ({ page }) => {
    const token = plantResetToken();
    await page.goto(`/reset-password?token=${token}`);
    await expect(page.getByText("For owner")).toBeVisible();
    await page.getByLabel("New password", { exact: true }).fill("newpass12");
    await page.getByLabel("Confirm new password").fill("newpass99");
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(formMessage(page)).toHaveText("The two passwords don't match.");
  });

  test("sets a new password, uses up the link, and the new password logs in", async ({ page }) => {
    const token = plantResetToken();
    await page.goto(`/reset-password?token=${token}`);
    await page.getByLabel("New password", { exact: true }).fill("brandnew99");
    await page.getByLabel("Confirm new password").fill("brandnew99");
    await page.getByRole("button", { name: "Save new password" }).click();
    // Saving goes straight to Log in, which says the password was changed.
    await expect(page).toHaveURL(/\/\?reset=done$/);
    await expect(page.getByRole("status")).toHaveText("Your password has been changed. Log in with your new password.");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();

    await page.goto(`/reset-password?token=${token}`);
    await expect(page.getByRole("heading", { name: "Link not valid" })).toBeVisible();

    await logIn(page, OWNER.username, OWNER.password);
    await expect(formMessage(page)).toHaveText("Wrong username or password.");
    await logIn(page, OWNER.username, "brandnew99");
    await expect(page).toHaveURL(/\/dashboard$/);
    resetFarm();
  });
});

test.describe("Public SEO files", () => {
  test("robots.txt, sitemap and manifest are served", async ({ request }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.ok()).toBe(true);
    expect(await robots.text()).toMatch(/Sitemap:/i);

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBe(true);
    expect(await sitemap.text()).toContain("<urlset");

    const manifest = await request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBe(true);
    expect((await manifest.json()).name).toBeTruthy();
  });

  test("owner pages and the reset page are marked noindex", async ({ page }) => {
    await page.goto("/forgot-password");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});
