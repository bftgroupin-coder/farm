import { expect, test, type Page } from "@playwright/test";
import { addDays, readFarm, resetFarm, thisMonth, todayISO, updateFarm, freshFarmForEachFile } from "./support/farm";

freshFarmForEachFile();
test.beforeEach(() => resetFarm());

/* ── Helpers (same formatting as src/lib/format.ts and src/lib/dates.ts) ── */

const litres = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString("en-IN")} L`;
const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** A summary tile in "Today at a glance", found by its label. */
function kpi(page: Page, label: string) {
  return page.getByRole("region", { name: "Today at a glance" }).locator(".card").filter({ has: page.getByText(label, { exact: true }) });
}

/** The links under "Needs attention" (each opens a cow). */
function alerts(page: Page) {
  return page.locator('main a[href^="/cows?cow="]');
}

function cowId(tag: string) {
  return readFarm().cows.find((c) => c.tag === tag)!.id;
}

test.describe("Dashboard with the demo farm", () => {
  test("shows today's date, a greeting and the page title", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveTitle(/Dashboard/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/);
    const long = new Date(`${todayISO()}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    await expect(page.getByText(long, { exact: true })).toBeVisible();
  });

  test("summary tiles add up the demo data", async ({ page }) => {
    const db = readFarm();
    const today = todayISO();
    const milk = db.milk.filter((m) => m.date === today);
    const morning = milk.filter((m) => m.session === "Morning").reduce((a, m) => a + m.litres, 0);
    const evening = milk.filter((m) => m.session === "Evening").reduce((a, m) => a + m.litres, 0);
    const supplied = db.supply.filter((s) => s.date === today).reduce((a, s) => a + s.litres, 0);
    const todays = db.expenses.filter((e) => e.date === today);

    await page.goto("/dashboard");
    await expect(kpi(page, "Total cows")).toContainText("8");
    await expect(kpi(page, "Total cows")).toContainText("6 milking · 1 dry · 1 heifer");
    await expect(kpi(page, "Milk today")).toContainText(litres(morning + evening));
    await expect(kpi(page, "Milk today")).toContainText(`Morning ${litres(morning)} · Evening ${litres(evening)}`);
    await expect(kpi(page, "Supplied today")).toContainText(litres(supplied));
    await expect(kpi(page, "Supplied today")).toContainText(`${litres(morning + evening - supplied)} kept for farm use`);
    await expect(kpi(page, "Expenses today")).toContainText(rupees(todays.reduce((a, e) => a + e.amount, 0)));
    await expect(kpi(page, "Expenses today")).toContainText(`${todays.length} ${todays.length === 1 ? "entry" : "entries"}`);
    await expect(kpi(page, "Goats on farm")).toContainText("5");
    await expect(kpi(page, "Goats on farm")).toContainText("In 1 batch");
  });

  test("Needs attention lists treatment, vaccines due and open calves, most urgent first", async ({ page }) => {
    const db = readFarm();
    const mastitis = db.health.find((h) => h.title.startsWith("Mastitis"))!;
    const offered = db.cows.find((c) => c.tag === "C-022")!.pregnancies![0]!.offeredOn!;

    await page.goto("/dashboard");
    const links = alerts(page);
    await expect(links).toHaveCount(5);
    await expect(links.nth(0)).toContainText("Treatment");
    await expect(links.nth(0)).toContainText("C-014 · Lakshmi");
    await expect(links.nth(0)).toContainText(`Mastitis — under treatment · ${shortDate(mastitis.date)}`);
    await expect(links.nth(1)).toContainText("C-027 · Ganga");
    await expect(links.nth(1)).toContainText("FMD (Foot & Mouth) due tomorrow");
    await expect(links.nth(2)).toContainText("C-031 · Kaveri");
    await expect(links.nth(2)).toContainText("FMD (Foot & Mouth) due in 3 days");
    await expect(links.nth(3)).toContainText("Calf to sell");
    await expect(links.nth(3)).toContainText("Female calf to offer to Ramesh K.");
    await expect(links.nth(4)).toContainText("Calf offered");
    await expect(links.nth(4)).toContainText(`Waiting on Suresh M. since ${shortDate(offered)}`);
  });

  test("an alert opens that cow on the Cows page", async ({ page }) => {
    await page.goto("/dashboard");
    await alerts(page).filter({ hasText: "C-027 · Ganga" }).click();
    await expect(page).toHaveURL(new RegExp(`/cows\\?cow=${cowId("C-027")}$`));
    await expect(page.getByRole("complementary", { name: "Selected cow" }).getByRole("heading", { name: "Ganga" })).toBeVisible();
  });

  test("the milk chart has a bar for today's produced and supplied milk", async ({ page }) => {
    const db = readFarm();
    const today = todayISO();
    const total = db.milk.filter((m) => m.date === today).reduce((a, m) => a + m.litres, 0);
    const supplied = db.supply.filter((s) => s.date === today).reduce((a, s) => a + s.litres, 0);
    await page.goto("/dashboard");
    await expect(page.getByRole("img", { name: `Today: ${litres(total)} produced` })).toBeVisible();
    await expect(page.getByRole("img", { name: `Today: ${litres(supplied)} supplied` })).toBeVisible();
    await expect(page.getByRole("img", { name: / produced$/ })).toHaveCount(7);
  });

  test("recent expenses show the five latest", async ({ page }) => {
    await page.goto("/dashboard");
    const card = page.locator("section.card").filter({ has: page.getByRole("heading", { name: "Recent expenses" }) });
    await expect(card.getByRole("listitem")).toHaveCount(5);
    await expect(card).toContainText("Cattle feed — 20 bags");
    await expect(card).toContainText("Antibiotics for C-014");
    await expect(card.getByRole("listitem").first()).toContainText("Today");
  });

  test("this month's card shows milk produced and a profit or loss line", async ({ page }) => {
    const month = thisMonth();
    const produced = readFarm()
      .milk.filter((m) => m.date.startsWith(month))
      .reduce((a, m) => a + m.litres, 0);
    const title = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

    await page.goto("/dashboard");
    const card = page.locator("section.card").filter({ has: page.getByRole("heading", { name: title }) });
    await expect(card.locator("dt", { hasText: "Milk produced" }).locator("+ dd")).toHaveText(litres(produced));
    await expect(card.getByText("Income", { exact: true })).toBeVisible();
    await expect(card.getByText("Expenses", { exact: true })).toBeVisible();
    await expect(card.locator("dt").filter({ hasText: /^(Profit|Loss)$/ })).toHaveCount(1);
  });

  test("header and card links go to the right screens", async ({ page }) => {
    const cases: [string, RegExp][] = [
      ["Add expense", /\/expenses$/],
      ["Record milk", /\/milk$/],
      ["All cows", /\/cows$/],
      ["View all", /\/expenses$/],
      ["Open Profit & Loss", /\/profit$/],
    ];
    for (const [name, url] of cases) {
      await page.goto("/dashboard");
      await page.getByRole("main").getByRole("link", { name, exact: true }).click();
      await expect(page, name).toHaveURL(url);
    }
  });

  test("the side menu marks Dashboard as the current page", async ({ page }) => {
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Cows" })).not.toHaveAttribute("aria-current", "page");
    await expect(nav.getByText("My Farm").filter({ visible: true })).toBeVisible();
  });
});

test.describe("Dashboard alerts react to the herd", () => {
  test("a sick cow goes to the top, with her latest health record", async ({ page }) => {
    updateFarm((db) => {
      db.cows.find((c) => c.tag === "C-003")!.health = "Sick";
    });
    await page.goto("/dashboard");
    const first = alerts(page).first();
    await expect(first).toContainText("Sick");
    await expect(first).toContainText("C-003 · Gauri");
    await expect(first).toContainText("Routine check-up");
  });

  test("calvings due within 14 days and overdue calvings are flagged", async ({ page }) => {
    const today = todayISO();
    updateFarm((db) => {
      db.cows.find((c) => c.tag === "C-019")!.pregnancies![0]!.due = addDays(today, 5);
      db.cows.find((c) => c.tag === "C-008")!.pregnancies![0]!.due = addDays(today, -2);
      db.cows.find((c) => c.tag === "C-003")!.pregnancies![0]!.due = today;
    });
    await page.goto("/dashboard");
    await expect(alerts(page).filter({ hasText: "C-019 · Sundari" })).toContainText(`Calving due ${shortDate(addDays(today, 5))} (5 days)`);
    await expect(alerts(page).filter({ hasText: "C-008 · Nandini" })).toContainText("Calving overdue by 2 days");
    await expect(alerts(page).filter({ hasText: "C-003 · Gauri" })).toContainText("Calving due today");
  });

  test("shows at most six alerts and says how many more there are", async ({ page }) => {
    updateFarm((db) => {
      for (const c of db.cows) c.health = "Sick";
    });
    // 8 sick + 2 vaccines due + calf to sell + calf offered = 12
    await page.goto("/dashboard");
    await expect(alerts(page)).toHaveCount(6);
    await expect(page.getByText("and 6 more on the")).toBeVisible();
    await expect(page.getByText("and 6 more on the").getByRole("link", { name: "Cows" })).toHaveAttribute("href", "/cows");
  });
});

test.describe("Dashboard on an empty farm", () => {
  test("shows friendly empty states", async ({ page }) => {
    updateFarm((db) => {
      db.cows = [];
      db.vaccinations = [];
      db.health = [];
      db.milk = [];
      db.supply = [];
      db.expenses = [];
      db.goats = [];
      db.salaryPayments = [];
    });
    await page.goto("/dashboard");
    await expect(kpi(page, "Total cows")).toContainText("No cows yet");
    await expect(kpi(page, "Milk today")).toContainText("—");
    await expect(kpi(page, "Milk today")).toContainText("Not recorded yet");
    await expect(kpi(page, "Supplied today")).toContainText("Not recorded yet");
    await expect(kpi(page, "Expenses today")).toContainText("₹0");
    await expect(kpi(page, "Expenses today")).toContainText("Nothing added yet");
    await expect(kpi(page, "Goats on farm")).toContainText("No goats right now");
    await expect(page.getByText("No milk recorded in the last 7 days.")).toBeVisible();
    await expect(page.getByText("All cows are healthy, with no vaccines or calvings due soon.")).toBeVisible();
    await expect(page.getByText("No expenses yet.")).toBeVisible();
  });

  test("milk recorded but not supplied says so", async ({ page }) => {
    updateFarm((db) => {
      db.supply = db.supply.filter((s) => s.date !== todayISO());
    });
    await page.goto("/dashboard");
    await expect(kpi(page, "Supplied today")).toContainText("No supply recorded yet");
  });
});
