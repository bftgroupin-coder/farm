import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Cow } from "../src/lib/types";
import { addDays, formMessage, readFarm, resetFarm, todayISO, updateFarm, freshFarmForEachFile } from "./support/farm";

freshFarmForEachFile();
test.beforeEach(() => resetFarm());

const GESTATION_DAYS = 283;

/* ── Helpers ───────────────────────────────────────────────── */

function cow(tag: string): Cow {
  return readFarm().cows.find((c) => c.tag === tag)!;
}

function herd(page: Page) {
  return page.getByRole("region", { name: "Herd list" });
}

function herdRows(page: Page) {
  return herd(page).locator("tbody tr");
}

/**
 * The cow's own page (details, price, calf, records). Next keeps pages you
 * left in the document, hidden, so only the visible one counts.
 */
function panel(page: Page) {
  return page.locator("main").filter({ visible: true });
}

async function go(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/** Open the herd list, with optional filters, and wait until the page is interactive. */
async function openCows(page: Page, query = "") {
  await go(page, `/cows${query ? `?${query}` : ""}`);
}

/** Open one cow's page, optionally with a record form open (add=health / add=vaccine). */
async function openCow(page: Page, tag: string, query = "") {
  await go(page, `/cows/${cow(tag).id}${query ? `?${query}` : ""}`);
}

/** Open one cow's edit page. */
async function openEdit(page: Page, tag: string, query = "") {
  await go(page, `/cows/${cow(tag).id}/edit${query ? `?${query}` : ""}`);
}

/** The herd list row for a cow, after going back to the list. */
async function listRow(page: Page, name: string) {
  await openCows(page);
  return herdRows(page).filter({ hasText: name });
}

/** Pick one of the big segmented choices (they are radios inside labels). */
async function choose(scope: Locator, text: string) {
  await scope.locator("label").filter({ hasText: new RegExp(`^${text}$`) }).click();
}

/** Let a form submit without the browser's own checks, to test the server's. */
async function skipBrowserChecks(form: Locator) {
  await form.evaluate((f: HTMLFormElement) => {
    f.noValidate = true;
    f.querySelectorAll("[required],[min],[max]").forEach((el) => {
      el.removeAttribute("required");
      el.removeAttribute("min");
      el.removeAttribute("max");
    });
  });
}

/* ── The herd list ─────────────────────────────────────────── */

test.describe("Herd list", () => {
  test("lists the demo herd with counts, statuses and prices", async ({ page }) => {
    await openCows(page);
    await expect(page).toHaveTitle(/Cows/);
    await expect(page.getByText("8 cows · 6 milking · 1 dry")).toBeVisible();
    await expect(herdRows(page)).toHaveCount(8);

    const row = (name: string) => herdRows(page).filter({ hasText: name });
    await expect(row("Lakshmi")).toContainText("Under treatment");
    await expect(row("Lakshmi")).toContainText("Calf to sell");
    await expect(row("Ganga")).toContainText("Vaccine due");
    await expect(row("Kaveri")).toContainText("Vaccine due");
    await expect(row("Sundari")).toContainText("Dry");
    await expect(row("Sundari")).toContainText("Pregnant");
    await expect(row("Radha")).toContainText("Heifer");
    await expect(row("Radha")).toContainText("Not set");
    await expect(row("Kamdhenu")).toContainText("Healthy");
    await expect(row("Kamdhenu")).toContainText("Calf offered");
    await expect(row("Kamdhenu")).toContainText("14.1 L");
    await expect(row("Kamdhenu")).toContainText("₹85,000");
  });

  test("search filters by name or tag after a short pause", async ({ page }) => {
    await openCows(page);
    await page.getByLabel("Search").fill("gau");
    await expect(page).toHaveURL(/q=gau/);
    await expect(herdRows(page)).toHaveCount(1);
    await expect(herdRows(page)).toContainText("Gauri");

    await page.getByLabel("Search").fill("C-01");
    await expect(page).toHaveURL(/q=C-01/);
    await expect(herdRows(page)).toHaveCount(2);
    await expect(herd(page)).toContainText("Lakshmi");
    await expect(herd(page)).toContainText("Sundari");
  });

  test("filters by health status and by shed, and Clear filters resets them", async ({ page }) => {
    await openCows(page);
    await page.getByRole("form", { name: "Filter herd" }).getByLabel("Health status").selectOption("Vaccine due");
    await expect(page).toHaveURL(/status=Vaccine\+due/);
    await expect(herdRows(page)).toHaveCount(2);

    await page.getByRole("form", { name: "Filter herd" }).getByLabel("Health status").selectOption("");
    await page.getByRole("form", { name: "Filter herd" }).getByLabel("Shed").selectOption("Shed B");
    await expect(page).toHaveURL(/shed=Shed\+B/);
    await expect(herdRows(page)).toHaveCount(4);
    for (const name of ["Lakshmi", "Sundari", "Kaveri", "Radha"]) await expect(herd(page)).toContainText(name);

    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page).not.toHaveURL(/shed=Shed/);
    await expect(herdRows(page)).toHaveCount(8);
    await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
  });

  test("says so when no cow matches", async ({ page }) => {
    await openCows(page, "q=zzz");
    await expect(page.getByText("No cows match these filters.")).toBeVisible();
  });

  test("filters can be combined through the URL", async ({ page }) => {
    await openCows(page, "status=Healthy&shed=Shed+A");
    await expect(herdRows(page)).toHaveCount(3);
    await expect(herd(page)).toContainText("Gauri");
    await expect(herd(page)).toContainText("Nandini");
    await expect(herd(page)).toContainText("Kamdhenu");
  });

  test("View opens the cow on a page of her own", async ({ page }) => {
    await openCows(page);
    await page.getByRole("link", { name: "View Kaveri" }).click();
    await expect(page).toHaveURL(new RegExp(`/cows/${cow("C-031").id}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Kaveri", exact: true })).toBeVisible();
    await expect(page).toHaveTitle(/Kaveri \(C-031\)/);
    await expect(panel(page)).toContainText("C-031 · Jersey");
    await expect(panel(page)).toContainText("Anil D.");
    await expect(page.getByRole("complementary")).toHaveCount(0);

    await page.getByRole("link", { name: "All cows" }).click();
    await expect(page).toHaveURL(/\/cows$/);
    await expect(herdRows(page)).toHaveCount(8);
  });

  test("clicking anywhere on a row opens that cow", async ({ page }) => {
    await openCows(page);
    await herdRows(page).filter({ hasText: "Kaveri" }).getByRole("cell", { name: "Jersey" }).click();
    await expect(page).toHaveURL(new RegExp(`/cows/${cow("C-031").id}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Kaveri", exact: true })).toBeVisible();
  });

  test("a row's Edit opens that cow's edit page", async ({ page }) => {
    await openCows(page);
    await page.getByRole("link", { name: "Edit Kaveri (C-031)" }).click();
    await expect(page).toHaveURL(new RegExp(`/cows/${cow("C-031").id}/edit$`));
    await expect(page.getByRole("form", { name: "Edit Kaveri" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Edit Kaveri", exact: true })).toBeVisible();
  });

  test("a row's Delete asks first, then removes the cow from the list", async ({ page }) => {
    await openCows(page);
    const row = herdRows(page).filter({ hasText: "Kaveri" });
    await row.getByTitle("Delete Kaveri (C-031)", { exact: true }).click();
    await expect(row.getByText("Delete Kaveri (C-031) with all her health records and vaccinations?")).toBeVisible();
    await row.getByRole("button", { name: "Yes, delete Kaveri" }).click();
    await expect(herdRows(page).filter({ hasText: "Kaveri" })).toHaveCount(0);
    expect(readFarm().cows.some((c) => c.tag === "C-031")).toBe(false);
  });

  test("old links to a cow (/cows?cow=…) open her page", async ({ page }) => {
    await go(page, `/cows?cow=${cow("C-003").id}`);
    await expect(page).toHaveURL(new RegExp(`/cows/${cow("C-003").id}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Gauri", exact: true })).toBeVisible();
  });

  test("a cow that doesn't exist shows Not found", async ({ page }) => {
    await page.goto("/cows/no-such-cow");
    // The page streams, so the status is already sent: check what it shows.
    await expect(page.getByText("This page could not be found.")).toBeVisible();
  });

  test("the cow page shows her vaccinations and health records", async ({ page }) => {
    await openCow(page, "C-027");
    await expect(page.getByRole("heading", { level: 1, name: "Ganga", exact: true })).toBeVisible();
    await expect(panel(page).getByRole("listitem").filter({ hasText: "FMD (Foot & Mouth)" })).toContainText("Due tomorrow");
    await expect(panel(page).getByRole("listitem").filter({ hasText: "HS (Haemorrhagic Septicaemia)" })).toContainText("Done ·");
    await expect(panel(page)).toContainText("Routine check-up");
  });
});

/* ── Adding a cow ──────────────────────────────────────────── */

test.describe("Add cow", () => {
  test("adds a farm-born cow and opens her page", async ({ page }) => {
    await openCows(page);
    await page.getByRole("link", { name: "Add cow" }).click();
    await expect(page).toHaveURL(/\/cows\/new$/);
    const form = page.getByRole("form", { name: "Add cow" });
    await expect(form).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Add cow", exact: true })).toBeVisible();

    await form.getByLabel("Tag number").fill("c-050");
    await form.getByLabel("Name", { exact: true }).fill("Bela");
    await form.getByLabel("Breed").fill("Gir");
    await form.getByLabel("Date of birth").fill(addDays(todayISO(), -400));
    await form.getByLabel("Shed", { exact: true }).fill("Shed C");
    await form.getByLabel("Milking status").selectOption("Heifer");
    await form.getByLabel("Notes").fill("Calm, eats well");
    await choose(form, "Born on our farm");
    await expect(form.getByLabel("Bought from (seller)")).toHaveCount(0);
    await form.getByRole("button", { name: "Save cow" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Bela", exact: true })).toBeVisible();
    await expect(panel(page)).toContainText("Born on farm");
    await expect(panel(page)).toContainText("Calm, eats well");

    const saved = cow("C-050");
    expect(saved).toMatchObject({ tag: "C-050", name: "Bela", breed: "Gir", shed: "Shed C", lactation: "Heifer", health: "Healthy", source: "farm", notes: "Calm, eats well" });
    expect(saved.seller).toBeUndefined();
    expect(saved.pregnancies).toBeUndefined();
    await expect(page).toHaveURL(new RegExp(`/cows/${saved.id}$`));

    // Back on the list: one more cow, and the new shed is in the shed filter.
    await openCows(page);
    await expect(page.getByText("9 cows · 6 milking · 1 dry")).toBeVisible();
    await expect(page.getByRole("form", { name: "Filter herd" }).getByLabel("Shed").locator("option", { hasText: "Shed C" })).toHaveCount(1);
  });

  test("adds a bought, pregnant cow with a calf deal; the calving date fills itself in", async ({ page }) => {
    const today = todayISO();
    const inseminated = addDays(today, -100);
    await go(page, "/cows/new");
    const form = page.getByRole("form", { name: "Add cow" });

    await form.getByLabel("Tag number").fill("C-051");
    await form.getByLabel("Name", { exact: true }).fill("Chandni");
    await form.getByLabel("Avg milk / day (L)").fill("8.5");
    await form.getByLabel("Bought from (seller)").fill("Mahesh P.");
    await form.getByLabel("Seller phone").fill("9876543210");
    await form.getByLabel("Bought on").fill(addDays(today, -30));
    await form.getByLabel("Price paid (₹)").fill("61000");
    await choose(form, "Yes, pregnant");
    await form.getByLabel("Insemination date").fill(inseminated);
    await expect(form.getByLabel("Expected calving")).toHaveValue(addDays(inseminated, GESTATION_DAYS));
    await expect(form.getByText("Sell the calf back to Mahesh P.?")).toBeVisible();
    await form.getByLabel("Agreed calf price (₹)").fill("9000");
    await form.getByRole("button", { name: "Save cow" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Chandni", exact: true })).toBeVisible();
    await expect(panel(page)).toContainText("When born, the calf goes to Mahesh P., who sold us Chandni.");

    const saved = cow("C-051");
    expect(saved).toMatchObject({
      source: "bought",
      seller: "Mahesh P.",
      sellerPhone: "9876543210",
      boughtOn: addDays(today, -30),
      boughtPrice: 61000,
      sellBack: true,
      agreedCalfPrice: 9000,
      avgMilk: 8.5,
      breed: "Unknown",
    });
    expect(saved.pregnancies).toHaveLength(1);
    expect(saved.pregnancies![0]).toMatchObject({ stage: "pregnant", inseminated, due: addDays(inseminated, GESTATION_DAYS) });
  });

  test("a bought cow with no calf deal saves sellBack off", async ({ page }) => {
    await go(page, "/cows/new");
    const form = page.getByRole("form", { name: "Add cow" });
    await form.getByLabel("Tag number").fill("C-052");
    await form.getByLabel("Name", { exact: true }).fill("Durga");
    await form.getByLabel("Bought from (seller)").fill("Ramesh K.");
    await choose(form, "Yes, pregnant");
    await form.getByLabel("Expected calving").fill(addDays(todayISO(), 60));
    await choose(form.getByRole("radiogroup", { name: /Sell the calf back/ }), "No");
    await expect(form.getByLabel("Agreed calf price (₹)")).toHaveCount(0);
    await form.getByRole("button", { name: "Save cow" }).click();

    await expect(panel(page)).toContainText("No buy-back deal with Ramesh K.");
    expect(cow("C-052")).toMatchObject({ sellBack: false });
    expect(cow("C-052").agreedCalfPrice).toBeUndefined();
  });

  test("refuses a tag that is already used and keeps what was typed", async ({ page }) => {
    await go(page, "/cows/new");
    const form = page.getByRole("form", { name: "Add cow" });
    await form.getByLabel("Tag number").fill("c-003");
    await form.getByLabel("Name", { exact: true }).fill("Copy");
    await form.getByLabel("Bought from (seller)").fill("Someone");
    await form.getByRole("button", { name: "Save cow" }).click();
    await expect(form.getByText("A cow with tag C-003 already exists.")).toBeVisible();
    await expect(form.getByLabel("Name", { exact: true })).toHaveValue("Copy");
    expect(readFarm().cows).toHaveLength(8);
  });

  test("the browser stops a cow with no tag, name or seller", async ({ page }) => {
    await go(page, "/cows/new");
    const form = page.getByRole("form", { name: "Add cow" });
    await form.getByRole("button", { name: "Save cow" }).click();
    expect(await form.getByLabel("Tag number").evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
    await expect(form).toBeVisible();
    expect(readFarm().cows).toHaveLength(8);
  });

  test("the server checks the seller and the pregnancy dates too", async ({ page }) => {
    const today = todayISO();
    await go(page, "/cows/new");
    const form = page.getByRole("form", { name: "Add cow" });
    await form.getByLabel("Tag number").fill("C-060");
    await form.getByLabel("Name", { exact: true }).fill("Test");
    await skipBrowserChecks(form);
    await form.getByRole("button", { name: "Save cow" }).click();
    await expect(form.getByText("Enter who you bought her from.")).toBeVisible();

    await form.getByLabel("Bought from (seller)").fill("Anil D.");
    await form.getByLabel("Bought on").fill(addDays(today, 3));
    await form.getByRole("button", { name: "Save cow" }).click();
    await expect(form.getByText("The bought-on date can't be in the future.")).toBeVisible();

    await form.getByLabel("Bought on").fill("");
    await choose(form, "Yes, pregnant");
    await skipBrowserChecks(form);
    await form.getByRole("button", { name: "Save cow" }).click();
    await expect(form.getByText("Enter the expected calving date.")).toBeVisible();

    await form.getByLabel("Insemination date").fill(addDays(today, -10));
    await form.getByLabel("Expected calving").fill(addDays(today, -20));
    await skipBrowserChecks(form);
    await form.getByRole("button", { name: "Save cow" }).click();
    await expect(form.getByText("Expected calving must be after the insemination date.")).toBeVisible();

    await form.getByLabel("Avg milk / day (L)").fill("500");
    await form.getByLabel("Expected calving").fill(addDays(today, 200));
    await skipBrowserChecks(form);
    await form.getByRole("button", { name: "Save cow" }).click();
    await expect(form.getByText("Avg milk must be a number between 0 and 100.")).toBeVisible();

    expect(readFarm().cows.find((c) => c.tag === "C-060")).toBeUndefined();
  });

  test("Cancel goes back to the herd list", async ({ page }) => {
    await go(page, "/cows/new");
    await page.getByRole("form", { name: "Add cow" }).getByRole("link", { name: "Cancel" }).first().click();
    await expect(page).toHaveURL(/\/cows$/);
    await expect(page.getByRole("form", { name: "Add cow" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Add cow" })).toBeVisible();
  });
});

/* ── Editing, price, records, deleting ─────────────────────── */

test.describe("Edit a cow", () => {
  test("Edit on her page opens the edit page; saving goes back to her page", async ({ page }) => {
    await openCow(page, "C-003");
    await page.getByRole("link", { name: "Edit Gauri" }).click();
    await expect(page).toHaveURL(new RegExp(`/cows/${cow("C-003").id}/edit$`));
    const form = page.getByRole("form", { name: "Edit Gauri" });
    await expect(form.getByLabel("Name", { exact: true })).toHaveValue("Gauri");
    await expect(form.getByLabel("Bought from (seller)")).toHaveValue("Suresh M.");
    await expect(form.getByLabel("Expected calving")).toHaveValue(cow("C-003").pregnancies![0]!.due);

    await form.getByLabel("Name", { exact: true }).fill("Gauri Devi");
    await form.getByLabel("Health status").selectOption("Sick");
    await form.getByLabel("Avg milk / day (L)").fill("12.5");
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL(new RegExp(`/cows/${cow("C-003").id}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Gauri Devi", exact: true })).toBeVisible();
    await expect(panel(page)).toContainText("Sick");
    expect(cow("C-003")).toMatchObject({ name: "Gauri Devi", health: "Sick", avgMilk: 12.5 });
    await expect(await listRow(page, "Gauri Devi")).toContainText("12.5 L");
  });

  test("switching to Born on our farm clears the seller details", async ({ page }) => {
    await openEdit(page, "C-027");
    const form = page.getByRole("form", { name: "Edit Ganga" });
    await choose(form, "Born on our farm");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(panel(page)).toContainText("Born on farm");
    const saved = cow("C-027");
    expect(saved.source).toBe("farm");
    expect(saved.seller).toBeUndefined();
    expect(saved.boughtPrice).toBeUndefined();
  });

  test("answering No removes a pregnancy", async ({ page }) => {
    await openEdit(page, "C-003");
    const form = page.getByRole("form", { name: "Edit Gauri" });
    await choose(form.getByRole("radiogroup", { name: "Is she pregnant?" }), "No");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(panel(page)).toContainText("Gauri is not pregnant now.");
    expect(cow("C-003").pregnancies).toBeUndefined();
  });

  test("a cow whose calf is not sold yet can't start a new pregnancy", async ({ page }) => {
    await openEdit(page, "C-014");
    const form = page.getByRole("form", { name: "Edit Lakshmi" });
    await expect(form).toContainText("Lakshmi’s calf is not sold yet. Finish the calf sale first");
    await expect(form.getByText("Is she pregnant?")).toHaveCount(0);
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lakshmi", exact: true })).toBeVisible();
    // The calf deal is kept.
    expect(cow("C-014")).toMatchObject({ sellBack: true, agreedCalfPrice: 12000 });
    expect(cow("C-014").pregnancies![0]!.stage).toBe("born");
  });

  test("Cancel goes back to her page with nothing changed", async ({ page }) => {
    await openEdit(page, "C-008");
    const form = page.getByRole("form", { name: "Edit Nandini" });
    await form.getByLabel("Name", { exact: true }).fill("Changed");
    await form.getByRole("link", { name: "Cancel" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/cows/${cow("C-008").id}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Nandini", exact: true })).toBeVisible();
    expect(cow("C-008").name).toBe("Nandini");
  });
});

test.describe("Price", () => {
  test("sets and clears a cow's price", async ({ page }) => {
    await openCow(page, "C-036");
    const form = page.getByRole("form", { name: "Price for Radha" });
    await expect(form).toContainText("Current: Not set");
    await form.getByLabel("Price (₹)").fill("40000");
    await form.getByRole("button", { name: "Save price" }).click();
    await expect(formMessage(page).filter({ hasText: "Price saved for Radha" })).toBeVisible();
    await expect(form).toContainText("Current: ₹40,000");
    expect(cow("C-036").price).toBe(40000);

    await form.getByLabel("Price (₹)").fill("");
    await form.getByRole("button", { name: "Save price" }).click();
    await expect(formMessage(page).filter({ hasText: "Price cleared for Radha" })).toBeVisible();
    await expect(form).toContainText("Current: Not set");
    expect(cow("C-036").price).toBeUndefined();
  });

  test("a bought cow's price starts at what was paid for her", async ({ page }) => {
    await openCows(page);
    await expect(herdRows(page).filter({ hasText: "Sundari" })).toContainText("₹50,000");

    await openCow(page, "C-019");
    const form = page.getByRole("form", { name: "Price for Sundari" });
    await expect(form).toContainText("Current: ₹50,000");
    await expect(form).toContainText("The ₹50,000 you paid for her.");
    await expect(form.getByLabel("Price (₹)")).toHaveValue("50000");

    await form.getByLabel("Price (₹)").fill("56000");
    await form.getByRole("button", { name: "Save price" }).click();
    await expect(formMessage(page).filter({ hasText: "Price saved for Sundari" })).toBeVisible();
    await expect(form).toContainText("Current: ₹56,000");
    await expect(form).toContainText("You paid ₹50,000 for her.");
    expect(cow("C-019").price).toBe(56000);

    await form.getByLabel("Price (₹)").fill("");
    await form.getByRole("button", { name: "Save price" }).click();
    await expect(formMessage(page).filter({ hasText: "Sundari's price is back to the ₹50,000 paid for her" })).toBeVisible();
    await expect(form).toContainText("Current: ₹50,000");
    expect(cow("C-019").price).toBeUndefined();
  });
});

test.describe("Health records and vaccinations", () => {
  test("adds a health record", async ({ page }) => {
    const today = todayISO();
    await openCow(page, "C-008");
    await panel(page).getByRole("link", { name: "Add health record" }).click();
    await expect(panel(page).getByRole("heading", { name: "Health record for Nandini" })).toBeVisible();
    await expect(panel(page).getByLabel("Date", { exact: true })).toHaveValue(today);
    await panel(page).getByLabel("What happened").fill("Limping on back leg");
    await panel(page).getByLabel("Details (optional)").fill("Hoof trimmed");
    await panel(page).getByRole("button", { name: "Save health record" }).click();

    await expect(formMessage(page).filter({ hasText: "Health record added." })).toBeVisible();
    await expect(panel(page).getByRole("listitem").filter({ hasText: "Limping on back leg" })).toContainText("Hoof trimmed");
    const saved = readFarm().health.find((h) => h.title === "Limping on back leg")!;
    expect(saved).toMatchObject({ cowId: cow("C-008").id, date: today, details: "Hoof trimmed" });

    await panel(page).getByRole("link", { name: "Close" }).click();
    await expect(panel(page).getByRole("heading", { name: "Health record for Nandini" })).toHaveCount(0);
  });

  test("logs a vaccination; one due soon makes a healthy cow Vaccine due", async ({ page }) => {
    const today = todayISO();
    await openCow(page, "C-008");
    await panel(page).getByRole("link", { name: "Log vaccination" }).click();
    await expect(panel(page).getByRole("heading", { name: "Log vaccination for Nandini" })).toBeVisible();
    await panel(page).getByLabel("Vaccine", { exact: true }).fill("BQ (Black Quarter)");
    await panel(page).getByLabel("Next due (optional)").fill(addDays(today, 3));
    await panel(page).getByRole("button", { name: "Save vaccination" }).click();

    await expect(formMessage(page).filter({ hasText: "Vaccination logged." })).toBeVisible();
    await expect(panel(page).getByRole("listitem").filter({ hasText: "BQ (Black Quarter)" })).toContainText("Due in 3 days");
    expect(readFarm().vaccinations.find((v) => v.vaccine === "BQ (Black Quarter)")).toMatchObject({ cowId: cow("C-008").id, date: today, nextDue: addDays(today, 3) });
    await expect(await listRow(page, "Nandini")).toContainText("Vaccine due");
  });

  test("edits and deletes a health record", async ({ page }) => {
    const id = cow("C-027").id;
    const record = readFarm().health.find((h) => h.cowId === id && h.title === "Routine check-up")!;
    await openCow(page, "C-027");
    await panel(page).getByRole("link", { name: /^Edit Routine check-up/ }).click();
    const form = page.getByRole("form", { name: "Edit health record" });
    await expect(form.getByLabel("What happened")).toHaveValue("Routine check-up");
    await form.getByLabel("What happened").fill("Routine check-up, all fine");
    await form.getByLabel("Details (optional)").fill("Weight good");
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(form).toHaveCount(0);
    const item = panel(page).getByRole("listitem").filter({ hasText: "Routine check-up, all fine" });
    await expect(item).toContainText("Weight good");
    expect(readFarm().health.find((h) => h.id === record.id)).toMatchObject({ title: "Routine check-up, all fine", details: "Weight good", date: record.date });

    await item.locator('summary[title^="Delete"]').click();
    await item.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(panel(page).getByRole("listitem").filter({ hasText: "Routine check-up" })).toHaveCount(0);
    expect(readFarm().health.some((h) => h.id === record.id)).toBe(false);
  });

  test("edits and deletes a vaccination", async ({ page }) => {
    const today = todayISO();
    const id = cow("C-027").id;
    const hs = readFarm().vaccinations.find((v) => v.cowId === id && v.vaccine.startsWith("HS"))!;
    await openCow(page, "C-027");
    await panel(page).getByRole("link", { name: /^Edit HS \(Haemorrhagic Septicaemia\)/ }).click();
    const form = page.getByRole("form", { name: "Edit vaccination" });
    await expect(form.getByLabel("Vaccine", { exact: true })).toHaveValue("HS (Haemorrhagic Septicaemia)");
    await form.getByLabel("Next due (optional)").fill(addDays(today, 2));
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(form).toHaveCount(0);
    const item = panel(page).getByRole("listitem").filter({ hasText: "HS (Haemorrhagic Septicaemia)" });
    await expect(item).toContainText("Due in 2 days");
    expect(readFarm().vaccinations.find((v) => v.id === hs.id)).toMatchObject({ date: hs.date, nextDue: addDays(today, 2) });

    await item.locator('summary[title^="Delete"]').click();
    await item.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(item).toHaveCount(0);
    expect(readFarm().vaccinations.some((v) => v.id === hs.id)).toBe(false);
  });

  test("next due must come after the date given", async ({ page }) => {
    const today = todayISO();
    await openCow(page, "C-008", "add=vaccine");
    await panel(page).getByLabel("Vaccine", { exact: true }).fill("Anthrax");
    await panel(page).getByLabel("Next due (optional)").fill(today);
    await panel(page).getByRole("button", { name: "Save vaccination" }).click();
    await expect(formMessage(page).filter({ hasText: "Next due date must be after the date given." })).toBeVisible();
    expect(readFarm().vaccinations.some((v) => v.vaccine === "Anthrax")).toBe(false);
  });
});

test.describe("Delete a cow", () => {
  test("deletes the cow with her health records and vaccinations", async ({ page }) => {
    const id = cow("C-036").id;
    await openCow(page, "C-036");
    await panel(page).getByTitle("Delete Radha", { exact: true }).click();
    await expect(panel(page)).toContainText("Delete Radha (C-036) with all her health records and vaccinations?");
    await panel(page).getByRole("button", { name: "Yes, delete Radha" }).click();

    await expect(page).toHaveURL(/\/cows$/);
    await expect(page.getByText("7 cows · 6 milking · 1 dry")).toBeVisible();
    await expect(herd(page)).not.toContainText("Radha");
    const db = readFarm();
    expect(db.cows.some((c) => c.id === id)).toBe(false);
    expect(db.health.some((h) => h.cowId === id)).toBe(false);
    expect(db.vaccinations.some((v) => v.cowId === id)).toBe(false);
  });
});

/* ── Pregnancy and calf ────────────────────────────────────── */

test.describe("Pregnancy and calf", () => {
  test("full flow for a bought cow: pregnancy, born, offered to the seller, sold to another buyer", async ({ page }) => {
    const today = todayISO();
    const inseminated = addDays(today, -280);
    await openCow(page, "C-027");
    await expect(panel(page)).toContainText("Ganga is not pregnant now.");

    // Record pregnancy opens the edit page with "Yes, pregnant" picked.
    await panel(page).getByRole("link", { name: "Record pregnancy" }).click();
    const form = page.getByRole("form", { name: "Edit Ganga" });
    await expect(form.getByRole("radio", { name: "Yes, pregnant" })).toBeChecked();
    await form.getByLabel("Insemination date").fill(inseminated);
    await expect(form.getByLabel("Expected calving")).toHaveValue(addDays(inseminated, GESTATION_DAYS));
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(panel(page)).toContainText("When born, the calf goes to Venkatesh R., who sold us Ganga.");
    expect(cow("C-027").pregnancies![0]).toMatchObject({ stage: "pregnant", inseminated, due: addDays(inseminated, GESTATION_DAYS) });

    // Calf born.
    const born = page.getByRole("form", { name: "Ganga's calf born" });
    await expect(born.getByLabel("Born on")).toHaveValue(today);
    await born.getByLabel("Calf", { exact: true }).selectOption("Male");
    await born.getByRole("button", { name: "Mark calf born" }).click();
    await expect(panel(page).getByText("This calf goes to Venkatesh R., who sold us Ganga.")).toBeVisible();
    expect(cow("C-027")).toMatchObject({ lastCalving: today });
    expect(cow("C-027").pregnancies![0]).toMatchObject({ stage: "born", calf: { sex: "Male", born: today } });

    // Offered to the seller.
    await panel(page).getByRole("button", { name: "Mark offered" }).click();
    await expect(panel(page).getByText("Calf offered to seller", { exact: true })).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Mark offered" })).toHaveCount(0);
    expect(cow("C-027").pregnancies![0]).toMatchObject({ stage: "offered", offeredOn: today });

    // The seller said no: sell to another buyer.
    await choose(panel(page).getByRole("radiogroup", { name: /calf to/ }), "Another buyerSeller said no");
    await panel(page).getByLabel("Buyer name").fill("Ravi Traders");
    await panel(page).getByLabel("Calf price (₹)").fill("11000");
    await panel(page).getByLabel("Payment").selectOption("Pending");
    await panel(page).getByRole("button", { name: "Sell calf to Ravi Traders" }).click();

    await expect(panel(page).getByRole("status")).toContainText("Calf sold to Ravi Traders for ₹11,000");
    await expect(panel(page).getByRole("status")).toContainText("Payment pending");
    await expect(panel(page)).toContainText("Venkatesh R. did not take it. Sold to Ravi Traders.");
    expect(cow("C-027").pregnancies![0]).toMatchObject({ stage: "sold", sale: { buyer: "Ravi Traders", amount: 11000, payment: "Pending", date: today } });
    await expect(await listRow(page, "Ganga")).not.toContainText("Calf");
  });

  test("sells a calf back to the seller at the agreed price", async ({ page }) => {
    await openCow(page, "C-014");
    await expect(panel(page).getByLabel("Calf price (₹)")).toHaveValue("12000");
    await panel(page).getByRole("button", { name: "Sell calf to Ramesh K." }).click();
    await expect(panel(page).getByRole("status")).toContainText("Calf sold to Ramesh K. for ₹12,000");
    await expect(panel(page)).toContainText("Calf sold back to Ramesh K., who sold us Lakshmi.");
    expect(cow("C-014").pregnancies![0]).toMatchObject({ stage: "sold", sale: { buyer: "Ramesh K.", amount: 12000, payment: "Received" } });
  });

  test("a calf can't be sold without a price", async ({ page }) => {
    await openCow(page, "C-022");
    await panel(page).getByLabel("Calf price (₹)").fill("");
    await panel(page).getByRole("button", { name: "Sell calf to Suresh M." }).click();
    expect(await panel(page).getByLabel("Calf price (₹)").evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
    expect(cow("C-022").pregnancies![0]!.stage).toBe("offered");
  });

  test("a farm-born cow's calf goes to any buyer, with no offer step", async ({ page }) => {
    const today = todayISO();
    await openEdit(page, "C-036", "preg=yes");
    const form = page.getByRole("form", { name: "Edit Radha" });
    await expect(form.getByText(/Sell the calf back/)).toHaveCount(0);
    await form.getByLabel("Expected calving").fill(addDays(today, 30));
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(panel(page)).toContainText("Born on our farm, so the calf can go to any buyer.");

    await page.getByRole("form", { name: "Radha's calf born" }).getByRole("button", { name: "Mark calf born" }).click();
    await expect(panel(page).getByLabel("Buyer name")).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Mark offered" })).toHaveCount(0);
    await expect(panel(page).getByRole("radiogroup", { name: /calf to/ })).toHaveCount(0);

    await panel(page).getByLabel("Buyer name").fill("Local trader");
    await panel(page).getByLabel("Calf price (₹)").fill("7000");
    await panel(page).getByRole("button", { name: "Sell calf to Local trader" }).click();
    await expect(panel(page).getByRole("status")).toContainText("Calf sold to Local trader for ₹7,000");
    await expect(panel(page)).toContainText("Born on our farm. Calf sold to Local trader.");
    expect(cow("C-036").pregnancies![0]).toMatchObject({ stage: "sold", calf: { sex: "Female", born: today }, sale: { buyer: "Local trader", amount: 7000 } });
  });

  test("Undo takes a calf step back: sale, then offer, then birth", async ({ page }) => {
    // Lakshmi's calf is waiting for Ramesh K.: sell it, then undo step by step.
    await openCow(page, "C-014");
    await panel(page).getByRole("button", { name: "Sell calf to Ramesh K." }).click();
    await expect(panel(page).getByRole("status")).toContainText("Calf sold to Ramesh K.");
    const before = cow("C-014").pregnancies![0]!;

    await panel(page).getByText("Undo calf sale", { exact: true }).click();
    await panel(page).getByRole("button", { name: "Yes, undo calf sale" }).click();
    await expect(panel(page).getByRole("button", { name: "Sell calf to Ramesh K." })).toBeVisible();
    const afterSale = cow("C-014").pregnancies![0]!;
    expect(afterSale.sale).toBeUndefined();
    expect(afterSale.stage).toBe(before.offeredOn ? "offered" : "born");

    if (afterSale.stage === "offered") {
      await panel(page).getByText("Undo offer to seller", { exact: true }).click();
      await panel(page).getByRole("button", { name: "Yes, undo offer to seller" }).click();
      await expect(panel(page).getByRole("button", { name: "Mark offered" })).toBeVisible();
    }

    await panel(page).getByText("Undo calf born", { exact: true }).click();
    await panel(page).getByRole("button", { name: "Yes, undo calf born" }).click();
    await expect(page.getByRole("form", { name: "Lakshmi's calf born" })).toBeVisible();
    const p = cow("C-014").pregnancies![0]!;
    expect(p.stage).toBe("pregnant");
    expect(p.calf).toBeUndefined();
  });

  test("after a calf is sold, a new pregnancy can be recorded", async ({ page }) => {
    await openCow(page, "C-031");
    await expect(panel(page).getByRole("status")).toContainText("Calf sold to Anil D. for ₹14,000");
    await openEdit(page, "C-031", "preg=yes");
    const form = page.getByRole("form", { name: "Edit Kaveri" });
    await form.getByLabel("Expected calving").fill(addDays(todayISO(), 90));
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Kaveri", exact: true })).toBeVisible();
    const preg = cow("C-031").pregnancies!;
    expect(preg).toHaveLength(2);
    expect(preg[0]!.stage).toBe("sold");
    expect(preg[1]).toMatchObject({ stage: "pregnant", due: addDays(todayISO(), 90) });
    await expect(await listRow(page, "Kaveri")).toContainText("Pregnant");
  });
});

/* ── Empty herd ────────────────────────────────────────────── */

test.describe("Empty herd", () => {
  test("shows the add form straight away, and the first cow starts the herd", async ({ page }) => {
    updateFarm((db) => {
      db.cows = [];
      db.health = [];
      db.vaccinations = [];
    });
    await openCows(page);
    await expect(page.getByText("0 cows · 0 milking · 0 dry")).toBeVisible();
    await expect(page.getByText("No cows yet. Add the first one to start the herd.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Herd list" })).toHaveCount(0);
    await expect(page.getByRole("form", { name: "Filter herd" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Add cow" })).toHaveCount(0);

    const form = page.getByRole("form", { name: "Add cow" });
    await form.getByLabel("Tag number").fill("C-001");
    await form.getByLabel("Name", { exact: true }).fill("Pehli");
    await choose(form, "Born on our farm");
    await form.getByRole("button", { name: "Save cow" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Pehli", exact: true })).toBeVisible();
    expect(readFarm().cows).toHaveLength(1);
    await openCows(page);
    await expect(page.getByText("1 cow · 1 milking · 0 dry")).toBeVisible();
    await expect(herdRows(page)).toHaveCount(1);
  });
});
