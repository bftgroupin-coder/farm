import { expect, test, type Page } from "@playwright/test";
import type { Cow, Expense, FarmData, Goat, SupplyRecord } from "../src/lib/types";
import { readFarm, resetFarm, thisMonth, todayISO, updateFarm, freshFarmForEachFile } from "./support/farm";
import { pdfLines, pdfTitle } from "./support/pdf-text";

freshFarmForEachFile();

/* ── A small farm with figures worked out by hand ──────────────
 *
 * This month (all on today's date):
 *   Milk   supply 100 L × ₹40 (Dairy A) + 50 L × ₹44 (Dairy B) = ₹6,200
 *          feed ₹1,000 (milk section)
 *   Cows   calf sale ₹12,000; vet ₹500 (cows section); a dry cow bought for ₹50,000
 *   Goats  one goat bought for ₹2,000 sold for ₹5,000; goat feed ₹300
 *   Farm   electricity ₹9,000, split by headcount:
 *          3 milking cows → Milk, 1 dry cow → Cows, 5 goats → Goats  (3/9, 1/9, 5/9)
 *          = ₹3,000 / ₹1,000 / ₹5,000
 *
 *   Milk   income 6,200   expense  4,000   profit   2,200   margin   35%
 *   Cows   income 12,000  expense 51,500   profit −39,500   margin −329%
 *   Goats  income 5,000   expense  7,300   profit  −2,300   margin  −46%
 *   Total  income 23,200  expense 62,800   profit −39,600   margin −171%
 *
 * Last month: supply 100 L × ₹40 = ₹4,000 profit, nothing else.
 */

function prevMonthOf(ym: string) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

const MONTH = thisMonth();
const PREV = prevMonthOf(MONTH);

function monthLabel(ym: string) {
  return new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

function plantLedger() {
  const today = todayISO();
  const now = new Date().toISOString();
  const owner = readFarm().users.find((u) => u.role === "authority")!.id;
  const base = { breed: "Gir", shed: "Shed A", health: "Healthy" as const, createdAt: now };
  const cows: Cow[] = [
    { ...base, id: "pl-c1", tag: "P-1", name: "Asha", birthDate: "2018-01-01", lactation: "Milking", source: "farm" },
    { ...base, id: "pl-c2", tag: "P-2", name: "Bela", birthDate: "2018-01-01", lactation: "Milking", source: "farm" },
    {
      ...base,
      id: "pl-c3",
      tag: "P-3",
      name: "Chandni",
      birthDate: "2018-01-01",
      lactation: "Milking",
      source: "farm",
      pregnancies: [
        {
          id: "pl-p1",
          stage: "sold",
          inseminated: "2025-01-01",
          due: "2025-10-10",
          calf: { sex: "Female", born: "2025-10-10" },
          sale: { date: today, buyer: "Neighbour", amount: 12000, payment: "Received", recordedBy: owner },
        },
      ],
    },
    { ...base, id: "pl-c4", tag: "P-4", name: "Dhara", birthDate: "2019-01-01", lactation: "Dry", source: "bought", seller: "Ramesh", boughtOn: today, boughtPrice: 50000 },
  ] as Cow[];

  const goat = (id: string, sale?: Goat["sale"]): Goat =>
    ({ id, batchId: "pl-b1", tag: id, purchaseDate: `${PREV}-15`, purchaseWeight: 15, purchasePrice: 2000, seller: "Market", createdBy: owner, createdAt: now, ...(sale ? { sale } : {}) }) as Goat;
  const goats = [goat("PG1"), goat("PG2"), goat("PG3"), goat("PG4"), goat("PG5", { date: today, weight: 20, amount: 5000, buyer: "Trader", recordedBy: owner })];

  const supply: SupplyRecord[] = [
    { id: "pl-s1", date: today, buyer: "Dairy A", litres: 100, rate: 40, recordedBy: owner },
    { id: "pl-s2", date: today, buyer: "Dairy B", litres: 50, rate: 44, recordedBy: owner },
    { id: "pl-s3", date: `${PREV}-15`, buyer: "Dairy A", litres: 100, rate: 40, recordedBy: owner },
  ] as SupplyRecord[];

  const exp = (id: string, category: Expense["category"], section: Expense["section"], amount: number): Expense =>
    ({ id, date: today, category, section, description: id, amount, addedBy: owner }) as Expense;
  const expenses = [
    exp("pl-e1", "Feed & fodder", "milk", 1000),
    exp("pl-e2", "Veterinary & medicine", "cows", 500),
    exp("pl-e3", "Feed & fodder", "goats", 300),
    exp("pl-e4", "Electricity & water", "farm", 9000),
  ];

  updateFarm((db: FarmData) => {
    db.cows = cows;
    db.goats = goats;
    db.goatBatches = [{ id: "pl-b1", name: "Batch P", purchaseDate: `${PREV}-15`, seller: "Market", createdBy: owner, createdAt: now }] as FarmData["goatBatches"];
    db.supply = supply;
    db.milk = [];
    db.expenses = expenses;
    db.salaryPayments = [];
    db.health = [];
    db.vaccinations = [];
  });
}

const summary = (page: Page) => page.getByRole("region", { name: "Summary" });
const comparisonRow = (page: Page, name: string) =>
  page
    .getByRole("region", { name: "Section comparison" })
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name, exact: true }) });

test.describe("Profit & Loss with known figures", () => {
  test.beforeEach(() => {
    resetFarm();
    plantLedger();
  });
  test.afterAll(() => resetFarm());

  test("summary tiles show this month's income, expenses, loss and margin", async ({ page }) => {
    await page.goto("/profit");
    await expect(page.getByRole("heading", { level: 1, name: "Profit & Loss" })).toBeVisible();
    const s = summary(page);
    await expect(s).toContainText("Income₹23,200");
    await expect(s).toContainText("Expenses₹62,800");
    await expect(s).toContainText("Loss−₹39,600");
    await expect(s).toContainText("−171%");
    // Profit went from +₹4,000 last month to −₹39,600: down ₹43,600.
    await expect(s).toContainText("down ₹43,600 vs last month");
    await expect(page.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  });

  test("the comparison table splits income and expenses by section", async ({ page }) => {
    await page.goto("/profit");
    await expect(comparisonRow(page, "Milk")).toContainText(/₹6,200.*₹4,000.*₹2,200.*35%/);
    await expect(comparisonRow(page, "Cows")).toContainText(/₹12,000.*₹51,500.*−₹39,500.*−329%/);
    await expect(comparisonRow(page, "Goats")).toContainText(/₹5,000.*₹7,300.*−₹2,300.*−46%/);
    await expect(comparisonRow(page, "Total")).toContainText(/₹23,200.*₹62,800.*−₹39,600.*−171%/);

    await expect(page.getByRole("img", { name: "Milk income ₹6,200" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Cows expense ₹51,500" })).toBeVisible();
  });

  test("whole-farm costs are split by headcount", async ({ page }) => {
    await page.goto("/profit");
    await expect(page.getByText("Whole-farm costs (expenses not marked for one section) are split by headcount this month")).toContainText(
      "Milk 33%, Cows 11%, Goats 56%",
    );
  });

  test("the month-by-month table lists six months with this month highlighted", async ({ page }) => {
    await page.goto("/profit");
    const table = page.getByRole("region", { name: "Month by month profit" });
    await expect(table.getByRole("row")).toHaveCount(7); // header + 6 months
    const current = table.locator('tr[aria-current="true"]');
    await expect(current).toContainText(monthLabel(MONTH));
    await expect(current).toContainText("−₹39,600");
    await expect(table.getByRole("row").filter({ hasText: monthLabel(PREV) })).toContainText("₹4,000");
  });

  test("a section tab shows where that section's money came from", async ({ page }) => {
    await page.goto("/profit");
    await page.getByRole("navigation", { name: "Section" }).getByRole("link", { name: "Goats" }).click();
    await expect(page).toHaveURL(new RegExp(`/profit\\?month=${MONTH}&tab=goats$`));
    await expect(page.getByRole("navigation", { name: "Section" }).getByRole("link", { name: "Goats" })).toHaveAttribute("aria-current", "page");

    const s = summary(page);
    await expect(s).toContainText("Income₹5,000");
    await expect(s).toContainText("Expenses₹7,300");
    await expect(s).toContainText(`Goats · ${monthLabel(MONTH)}`);
    const main = page.getByRole("main");
    await expect(main).toContainText("Goat sales");
    await expect(main).toContainText("Cost of goats sold");
    await expect(main).toContainText("Electricity & water");
    await expect(page.getByRole("link", { name: "Open Goats" })).toHaveAttribute("href", "/goats");

    await page.getByRole("navigation", { name: "Section" }).getByRole("link", { name: "Milk" }).click();
    await expect(page).toHaveURL(/tab=milk$/);
    await expect(summary(page)).toContainText("Income₹6,200");
    await expect(main).toContainText("Dairy A");
    await expect(main).toContainText("Dairy B");
  });

  test("the month picker switches to last month and keeps the open tab", async ({ page }) => {
    await page.goto("/profit?tab=milk");
    await page.getByLabel("Month", { exact: true }).selectOption(PREV);
    await expect(page).toHaveURL(new RegExp(`month=${PREV}`));
    await expect(page).toHaveURL(/tab=milk/);
    await expect(summary(page)).toContainText("Income₹4,000");
    await expect(summary(page)).toContainText("Expenses₹0");
    await expect(summary(page)).toContainText("Profit₹4,000");
  });

  test("an unknown month in the URL falls back to this month", async ({ page }) => {
    await page.goto("/profit?month=1999-01&tab=nonsense");
    await expect(page.getByLabel("Month", { exact: true })).toHaveValue(MONTH);
    await expect(summary(page)).toContainText("Income₹23,200");
    await expect(page.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  });

  test("Download report gives the month as a PDF", async ({ page }) => {
    await page.goto("/profit");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download report" }).click()]);
    expect(download.suggestedFilename()).toBe(`profit-loss-${MONTH}.pdf`);

    const res = await page.request.get(`/profit/report?month=${MONTH}`);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    const body = await res.body();
    expect(await pdfTitle(body)).toBe(`Profit & Loss · ${monthLabel(MONTH)}`);
    const lines = await pdfLines(body);
    expect(lines).toContain("Profit & Loss");
    expect(lines).toContain(monthLabel(MONTH));
    expect(lines).toContain("Income | Expenses | Loss | Margin");
    expect(lines).toContain("₹23,200 | ₹62,800 | −₹39,600 | -171%");
    expect(lines).toContain("Milk | Income | Dairy A | ₹4,000");
    expect(lines).toContain("Milk | Income | Dairy B | ₹2,200");
    expect(lines).toContain("Cows | Income | Calf sales | ₹12,000");
    expect(lines).toContain("Cows | Expense | Cow purchases | ₹50,000");
    expect(lines).toContain("Goats | Expense | Cost of goats sold | ₹2,000");
    expect(lines).toContain("Milk | ₹6,200 | ₹4,000 | ₹2,200 | 35%");
    expect(lines).toContain("Cows | ₹12,000 | ₹51,500 | −₹39,500 | -329%");
    expect(lines).toContain("Total | ₹23,200 | ₹62,800 | −₹39,600 | -171%");
    expect(lines).toContain("Whole-farm costs are split by headcount: Milk 33%, Cows 11%, Goats 56%.");
  });

  test("the PDF report ignores a future or malformed month", async ({ page }) => {
    for (const asked of ["2999-01", "garbage"]) {
      const res = await page.request.get(`/profit/report?month=${asked}`);
      expect(res.headers()["content-disposition"]).toContain(`profit-loss-${MONTH}.pdf`);
    }
  });
});

test.describe("Profit & Loss on the demo farm", () => {
  test.beforeAll(() => resetFarm());

  test("milk income matches the milk supplied this month", async ({ page }) => {
    const data = readFarm();
    const milkIncome = data.supply.filter((s) => s.date.startsWith(MONTH)).reduce((a, s) => a + s.litres * s.rate, 0);
    const rupees = "₹" + Math.round(milkIncome).toLocaleString("en-IN");

    await page.goto("/profit");
    await expect(comparisonRow(page, "Milk")).toContainText(rupees);
    await expect(page.getByRole("img", { name: `Milk income ${rupees}` })).toBeVisible();
  });

  test("staff wages recorded on the Salary page show up as farm expenses", async ({ page }) => {
    const data = readFarm();
    const wages = data.expenses.filter((e) => e.date.startsWith(MONTH) && e.category === "Staff wages").reduce((a, e) => a + e.amount, 0);
    expect(wages).toBeGreaterThan(0);
    await page.goto("/profit?tab=milk");
    await expect(page.getByRole("main")).toContainText("Staff wages");
  });
});
