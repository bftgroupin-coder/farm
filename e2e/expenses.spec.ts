import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Expense } from "../src/lib/types";
import { addDays, FARM_FILE, formMessage, readFarm, resetFarm, thisMonth, todayISO, updateFarm, freshFarmForEachFile } from "./support/farm";
import { pdfLines, pdfTitle } from "./support/pdf-text";

freshFarmForEachFile();

const UPLOADS = path.join(path.dirname(FARM_FILE), "uploads");

/* ── Same formatting as src/lib/format.ts and src/lib/dates.ts ── */
const R = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const prevMonth = (ym: string) => addDays(`${ym}-01`, -1).slice(0, 7);

const monthExpenses = (ym: string) => readFarm().expenses.filter((e) => e.date.startsWith(ym));
const byDescription = (d: string) => readFarm().expenses.find((e) => e.description === d);

/** A 1×1 PNG, the smallest real photo a phone could send. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

const summary = (page: Page) => page.getByRole("region", { name: "Spending summary" });
const table = (page: Page) => page.getByRole("region", { name: "Expenses this month" });
const row = (page: Page, description: string) => table(page).getByRole("row").filter({ has: page.getByRole("cell", { name: description, exact: true }) });
const addForm = (page: Page) => page.getByRole("form", { name: "Add expense" });
const editForm = (page: Page) => page.getByRole("form", { name: "Edit expense" });

/** A summary figure (dt/dd pair) by its label. */
function stat(page: Page, label: string) {
  return summary(page).locator("dl > div").filter({ has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");
}

async function fillExpense(page: Page, v: { date?: string; amount?: string; category?: string; section?: string; description?: string }) {
  if (v.date !== undefined) await page.getByLabel("Date", { exact: true }).fill(v.date);
  if (v.amount !== undefined) await page.getByLabel("Amount (₹)").fill(v.amount);
  if (v.category !== undefined) await page.getByLabel("Category", { exact: true }).selectOption(v.category);
  if (v.section !== undefined) await page.getByLabel("For", { exact: true }).selectOption({ label: v.section });
  if (v.description !== undefined) await page.getByLabel("Description", { exact: true }).fill(v.description);
}

test.describe("Expenses: this month", () => {
  test.beforeAll(() => resetFarm());

  test("shows the month's spending, today's spending and bills pending", async ({ page }) => {
    const month = thisMonth();
    const list = monthExpenses(month);
    await page.goto("/expenses");
    await expect(page).toHaveTitle(/Expenses/);
    await expect(page.getByRole("heading", { name: "Expenses", level: 1 })).toBeVisible();
    await expect(page.locator("header span", { hasText: monthName(month) })).toBeVisible();

    await expect(stat(page, "Spent this month")).toHaveText(R(sum(list.map((e) => e.amount))));
    await expect(stat(page, "Today")).toHaveText(R(sum(list.filter((e) => e.date === todayISO()).map((e) => e.amount))));
    await expect(stat(page, "Bills pending")).toHaveText(String(list.filter((e) => !e.bill).length));
  });

  test("breaks the month down by category, largest first", async ({ page }) => {
    const list = monthExpenses(thisMonth());
    const total = sum(list.map((e) => e.amount));
    const cats = [...new Set(list.map((e) => e.category))]
      .map((name) => ({ name, amount: sum(list.filter((e) => e.category === name).map((e) => e.amount)) }))
      .sort((a, b) => b.amount - a.amount);
    await page.goto("/expenses");
    const items = summary(page).getByRole("listitem");
    await expect(items).toHaveCount(cats.length);
    for (const [i, c] of cats.entries()) {
      await expect(items.nth(i)).toContainText(c.name);
      await expect(items.nth(i)).toContainText(`${R(c.amount)} · ${Math.round((c.amount / total) * 100)}%`);
    }
  });

  test("lists every expense of the month with its details", async ({ page }) => {
    const list = monthExpenses(thisMonth());
    await page.goto("/expenses");
    await expect(table(page).getByRole("heading", { name: "Recent expenses" })).toBeVisible();
    await expect(table(page).locator("tbody tr")).toHaveCount(list.length);

    const feed = row(page, "Cattle feed — 20 bags");
    await expect(feed.getByRole("cell").nth(0)).toHaveText(shortDate(todayISO()));
    await expect(feed.getByRole("cell").nth(2)).toHaveText("Feed & fodder");
    await expect(feed.getByRole("cell").nth(3)).toHaveText("Milk");
    await expect(feed.getByRole("cell").nth(4)).toHaveText("Farm Owner");
    await expect(feed.getByRole("cell").nth(5)).toHaveText("Pending");
    await expect(feed.getByRole("cell").nth(6)).toHaveText("₹8,600");

    // Long category names are shortened in the table.
    await expect(row(page, "Antibiotics for C-014").getByRole("cell").nth(2)).toHaveText("Veterinary");
    await expect(row(page, "Electricity bill").getByRole("cell").nth(2)).toHaveText("Utilities");
    await expect(row(page, "Electricity bill").getByRole("cell").nth(3)).toHaveText("Whole farm");
  });

  test("salary payments link to Staff salary instead of being editable here", async ({ page }) => {
    const salary = monthExpenses(thisMonth()).find((e) => e.salaryPaymentId)!;
    await page.goto("/expenses");
    const link = page.getByRole("link", { name: `${salary.description}: change it on Staff salary` });
    await expect(link).toHaveAttribute("href", `/salary?month=${salary.date.slice(0, 7)}`);
    await expect(page.getByRole("link", { name: `Edit ${salary.description}` })).toHaveCount(0);

    // Opening its edit link by hand still shows the Add form, not an edit.
    await page.goto(`/expenses?edit=${salary.id}`);
    await expect(addForm(page)).toBeVisible();
    await expect(editForm(page)).toHaveCount(0);
  });
});

test.describe("Expenses: month picker", () => {
  test.beforeAll(() => resetFarm());

  test("picking an earlier month shows that month's expenses", async ({ page }) => {
    const last = prevMonth(thisMonth());
    const list = monthExpenses(last);
    await page.goto("/expenses");
    await page.getByLabel("Month", { exact: true }).selectOption(last);
    await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${last}$`));

    await expect(stat(page, `Spent in ${monthName(last)}`)).toHaveText(R(sum(list.map((e) => e.amount))));
    // "Today" only shows for the current month.
    await expect(stat(page, "Today")).toHaveCount(0);
    await expect(table(page).getByRole("heading", { name: `Expenses in ${monthName(last)}` })).toBeVisible();
    await expect(table(page).locator("tbody tr")).toHaveCount(list.length);
    await expect(page.getByRole("link", { name: "Download report" })).toHaveAttribute("href", `/expenses/report?month=${last}`);
  });

  test("offers the last 12 months, newest first", async ({ page }) => {
    await page.goto("/expenses");
    const options = page.getByLabel("Month", { exact: true }).locator("option");
    await expect(options).toHaveCount(12);
    await expect(options.first()).toHaveAttribute("value", thisMonth());
    await expect(options.first()).toHaveText(monthName(thisMonth()));
  });

  test("an out-of-range month falls back to this month", async ({ page }) => {
    await page.goto("/expenses?month=1999-01");
    await expect(stat(page, "Spent this month")).toBeVisible();
    await expect(page.getByLabel("Month", { exact: true })).toHaveValue(thisMonth());
  });

  test("switching month stays on the page and only fetches that month's data; Back is instant", async ({ page }) => {
    const twoBack = prevMonth(prevMonth(thisMonth()));
    await page.goto("/expenses");
    await page.waitForLoadState("networkidle");

    // No page load: just the month's JSON.
    const pageLoads: string[] = [];
    page.on("request", (r) => {
      if (r.resourceType() === "document") pageLoads.push(r.url());
    });
    const fetched = page.waitForRequest((r) => r.url().includes(`/api/expenses?month=${twoBack}`));
    await page.getByLabel("Month", { exact: true }).selectOption(twoBack);
    await fetched;
    await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${twoBack}$`));
    await expect(table(page).locator("tbody tr")).toHaveCount(monthExpenses(twoBack).length);

    // Back comes from the cache: no new request for this month.
    const again: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes(`/api/expenses?month=${thisMonth()}`)) again.push(r.url());
    });
    await page.goBack();
    await expect(page).toHaveURL(/\/expenses$/);
    await expect(stat(page, "Spent this month")).toHaveText(R(sum(monthExpenses(thisMonth()).map((e) => e.amount))));
    expect(again).toEqual([]);
    expect(pageLoads).toEqual([]);
  });

  test("the month data needs the owner to be logged in", async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
    const res = await anon.get(`/api/expenses?month=${thisMonth()}`);
    expect(res.status()).toBe(401);
    await anon.dispose();
  });

  test("the month data refuses a bad or future month", async ({ page }) => {
    for (const bad of ["nonsense", "2026-13", addDays(`${thisMonth()}-01`, 40).slice(0, 7)]) {
      expect((await page.request.get(`/api/expenses?month=${bad}`)).status(), bad).toBe(400);
    }
    const ok = await page.request.get(`/api/expenses?month=${thisMonth()}`);
    expect(ok.status()).toBe(200);
    expect((await ok.json()).rows).toHaveLength(monthExpenses(thisMonth()).length);
  });

  test("a month with no expenses says so", async ({ page }) => {
    const old = addDays(`${thisMonth()}-01`, -330).slice(0, 7);
    await page.goto(`/expenses?month=${old}`);
    await expect(table(page).getByText(`No expenses in ${monthName(old)}.`)).toBeVisible();
    await expect(summary(page).getByText(`Nothing spent in ${monthName(old)} yet.`)).toBeVisible();
    await expect(stat(page, "Bills pending")).toHaveText("0");
  });
});

test.describe("Expenses: adding", () => {
  test.beforeEach(() => resetFarm());

  test("the form starts on today with sensible defaults", async ({ page }) => {
    await page.goto("/expenses");
    await expect(page.getByLabel("Date", { exact: true })).toHaveValue(todayISO());
    await expect(page.getByLabel("Date", { exact: true })).toHaveAttribute("max", todayISO());
    await expect(page.getByLabel("Category", { exact: true })).toHaveValue("Feed & fodder");
    await expect(page.getByLabel("For", { exact: true })).toHaveValue("farm");
    const options = await page.getByLabel("Category", { exact: true }).locator("option").allTextContents();
    expect(options).toEqual(["Feed & fodder", "Veterinary & medicine", "Staff wages", "Electricity & water", "Repairs & maintenance", "Other"]);
    expect(await page.getByLabel("For", { exact: true }).locator("option").allTextContents()).toEqual(["Milk", "Cows", "Goats", "Whole farm"]);
  });

  test("saves an expense with its category and section", async ({ page }) => {
    const spentBefore = sum(monthExpenses(thisMonth()).map((e) => e.amount));
    await page.goto("/expenses");
    await fillExpense(page, { amount: "1234", category: "Repairs & maintenance", section: "Cows", description: "Shed gate welding" });
    await page.getByRole("button", { name: "Save expense" }).click();

    await expect(formMessage(page)).toHaveText("Expense of ₹1,234 saved.");
    const saved = byDescription("Shed gate welding")!;
    expect(saved).toMatchObject({ date: todayISO(), amount: 1234, category: "Repairs & maintenance", section: "cows" });
    expect(saved.bill).toBeUndefined();
    expect(saved.addedBy).toBe(readFarm().users.find((u) => u.role === "authority")!.id);
    expect(saved.addedAt).toBeTruthy();

    const r = row(page, "Shed gate welding");
    await expect(r.getByRole("cell").nth(2)).toHaveText("Repairs");
    await expect(r.getByRole("cell").nth(3)).toHaveText("Cows");
    await expect(r.getByRole("cell").nth(5)).toHaveText("Pending");
    await expect(r.getByRole("cell").nth(6)).toHaveText("₹1,234");
    await expect(stat(page, "Spent this month")).toHaveText(R(spentBefore + 1234));

    // The form clears for the next one.
    await expect(page.getByLabel("Description", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Amount (₹)")).toHaveValue("");
  });

  test("an expense on an earlier date is filed under that month", async ({ page }) => {
    const day = addDays(`${thisMonth()}-01`, -3);
    await page.goto("/expenses");
    await fillExpense(page, { date: day, amount: "500", description: "Last month's diesel", category: "Other" });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Expense of ₹500 saved.");
    await expect(row(page, "Last month's diesel")).toHaveCount(0);

    await page.goto(`/expenses?month=${day.slice(0, 7)}`);
    await expect(row(page, "Last month's diesel")).toBeVisible();
    expect(byDescription("Last month's diesel")!.date).toBe(day);
  });

  test("Other with a new name saves under that name and adds it to the dropdown", async ({ page }) => {
    await page.goto("/expenses");
    await expect(page.getByLabel(/^New category/)).toHaveCount(0);
    await fillExpense(page, { amount: "650", category: "Other", description: "Tractor diesel" });
    await page.getByLabel(/^New category/).fill("  Diesel  ");
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Expense of ₹650 saved.");

    expect(byDescription("Tractor diesel")!.category).toBe("Diesel");
    await expect(row(page, "Tractor diesel").getByRole("cell").nth(2)).toHaveText("Diesel");
    const options = page.getByLabel("Category", { exact: true }).locator("option");
    await expect(options).toHaveText(["Feed & fodder", "Veterinary & medicine", "Staff wages", "Electricity & water", "Repairs & maintenance", "Diesel", "Other"]);
    expect(readFarm().options?.expenseCategories).toContain("Diesel");

    // Typing an existing name (any case) reuses it rather than adding a copy.
    await fillExpense(page, { amount: "300", category: "Other", description: "More diesel" });
    await page.getByLabel(/^New category/).fill("diesel");
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Expense of ₹300 saved.");
    expect(byDescription("More diesel")!.category).toBe("Diesel");
    await expect(options).toHaveCount(7);
  });

  test("Other with the name left empty saves as Other", async ({ page }) => {
    await page.goto("/expenses");
    await fillExpense(page, { amount: "120", category: "Other", description: "Rope" });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Expense of ₹120 saved.");
    expect(byDescription("Rope")!.category).toBe("Other");
    await expect(page.getByLabel("Category", { exact: true }).locator("option")).toHaveCount(6);
  });

  test("saves a bill photo and the owner can open it", async ({ page }) => {
    await page.goto("/expenses");
    await fillExpense(page, { amount: "2500", description: "Mineral mixture" });
    await page.getByLabel("Bill / receipt").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Expense of ₹2,500 saved.");

    const saved = byDescription("Mineral mixture")!;
    expect(saved.bill).toMatchObject({ name: "receipt.png", type: "image/png" });
    expect(readFileSync(path.join(UPLOADS, saved.bill!.file)).equals(PNG)).toBe(true);

    const link = page.getByRole("link", { name: "Bill for Mineral mixture (opens in a new tab)", exact: true });
    await expect(page.getByRole("link", { name: "View Mineral mixture" })).toHaveAttribute("href", `/expenses/${saved.id}`);
    await expect(link).toHaveText("Attached");
    await expect(link).toHaveAttribute("href", `/expenses/bill/${saved.id}`);
    await expect(link).toHaveAttribute("target", "_blank");

    const [popup] = await Promise.all([page.waitForEvent("popup"), link.click()]);
    await popup.waitForLoadState();
    expect(popup.url()).toContain(`/expenses/bill/${saved.id}`);
    await popup.close();

    const res = await page.request.get(`/expenses/bill/${saved.id}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/png");
    expect(res.headers()["content-disposition"]).toBe('inline; filename="receipt.png"');
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect((await res.body()).equals(PNG)).toBe(true);
  });

  test("saves a PDF bill", async ({ page }) => {
    await page.goto("/expenses");
    await fillExpense(page, { amount: "900", description: "Vet invoice" });
    await page.getByLabel("Bill / receipt").setInputFiles({ name: "invoice.pdf", mimeType: "application/pdf", buffer: PDF });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Expense of ₹900 saved.");
    const saved = byDescription("Vet invoice")!;
    expect(saved.bill).toMatchObject({ name: "invoice.pdf", type: "application/pdf" });
    expect(saved.bill!.file).toMatch(/\.pdf$/);
    const res = await page.request.get(`/expenses/bill/${saved.id}`);
    expect(res.headers()["content-type"]).toBe("application/pdf");
  });

  test("refuses a bill that is not a photo or PDF", async ({ page }) => {
    await page.goto("/expenses");
    await fillExpense(page, { amount: "100", description: "Bad file" });
    await page.getByLabel("Bill / receipt").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Bills must be a photo (JPG, PNG, WEBP, HEIC) or a PDF.");
    expect(byDescription("Bad file")).toBeUndefined();
    // A refused entry keeps what was typed.
    await expect(page.getByLabel("Description", { exact: true })).toHaveValue("Bad file");
  });

  test("refuses a bill over 5 MB", async ({ page }) => {
    await page.goto("/expenses");
    await fillExpense(page, { amount: "100", description: "Huge bill" });
    // A PDF goes up as it is (only photos are shrunk first).
    const big = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(5 * 1024 * 1024 + 1024)]);
    await page.getByLabel("Bill / receipt").setInputFiles({ name: "huge.pdf", mimeType: "application/pdf", buffer: big });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Bill file is too large (max 5 MB).");
    expect(byDescription("Huge bill")).toBeUndefined();
    expect(existsSync(UPLOADS) ? readFarm().expenses.filter((e) => e.bill).length : 0).toBe(0);
  });

  test("a big phone photo is shrunk to a JPEG before it goes up", async ({ page }) => {
    await page.goto("/expenses");
    await fillExpense(page, { amount: "100", description: "Big photo" });
    const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
    await page.getByLabel("Bill / receipt").setInputFiles({ name: "IMG_2041.png", mimeType: "image/png", buffer: big });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Expense of ₹100 saved.");
    await expect.poll(() => byDescription("Big photo")?.bill).toMatchObject({ name: "IMG_2041.jpg", type: "image/jpeg" });
  });

  test("the file picker only offers photos and PDFs", async ({ page }) => {
    await page.goto("/expenses");
    await expect(page.getByLabel("Bill / receipt")).toHaveAttribute("accept", "image/jpeg,image/png,image/webp,image/heic,application/pdf");
  });

  test("the server refuses a blank description", async ({ page }) => {
    await page.goto("/expenses");
    await fillExpense(page, { amount: "100", description: "   " });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Please fill in description.");
  });

  test("the server refuses an amount under ₹1", async ({ page }) => {
    await page.goto("/expenses");
    await page.locator("#e-amount").evaluate((el) => el.removeAttribute("min"));
    await fillExpense(page, { amount: "0", description: "Nothing" });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Amount must be a number between 1 and 100000000.");
    expect(byDescription("Nothing")).toBeUndefined();
  });

  test("the server refuses a future date", async ({ page }) => {
    await page.goto("/expenses");
    await page.locator("#e-date").evaluate((el) => el.removeAttribute("max"));
    await fillExpense(page, { date: addDays(todayISO(), 5), amount: "100", description: "Next week" });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("The date can't be in the future.");
    expect(byDescription("Next week")).toBeUndefined();
  });

  test("the browser asks for the amount and description before sending", async ({ page }) => {
    const count = readFarm().expenses.length;
    await page.goto("/expenses");
    await page.getByRole("button", { name: "Save expense" }).click();
    expect(await page.getByLabel("Amount (₹)").evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
    await expect(formMessage(page)).toBeEmpty();
    expect(readFarm().expenses).toHaveLength(count);
  });
});

test.describe("Expenses: editing and deleting", () => {
  test.beforeEach(() => resetFarm());

  const target = () => byDescription("Milking machine service")!;

  test("Edit opens the expense in the form, and Cancel closes it", async ({ page }) => {
    const e = target();
    await page.goto("/expenses");
    await page.getByRole("link", { name: "Edit Milking machine service" }).click();
    await expect(page).toHaveURL(new RegExp(`/expenses\\?edit=${e.id}$`));
    await expect(editForm(page)).toBeVisible();
    await expect(editForm(page).getByText("Editing")).toBeVisible();
    await expect(row(page, "Milking machine service")).toHaveAttribute("aria-current", "true");
    await expect(page.getByLabel("Date", { exact: true })).toHaveValue(e.date);
    await expect(page.getByLabel("Amount (₹)")).toHaveValue(String(e.amount));
    await expect(page.getByLabel("Category", { exact: true })).toHaveValue(e.category);
    await expect(page.getByLabel("For", { exact: true })).toHaveValue(e.section!);
    await expect(page.getByLabel("Description", { exact: true })).toHaveValue(e.description);
    await expect(page.getByText("Bill / receipt (pending — attach now)")).toBeVisible();

    await editForm(page).getByRole("link", { name: "Cancel" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
    await expect(addForm(page)).toBeVisible();
  });

  test("clicking anywhere on a row opens the expense's own page", async ({ page }) => {
    const e = target();
    await page.goto("/expenses");
    await page.waitForLoadState("networkidle");
    await row(page, "Milking machine service").getByRole("cell", { name: "Milking machine service", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/expenses/${e.id}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Milking machine service", exact: true })).toBeVisible();
  });

  test("View shows every detail, and Edit on that page opens the form", async ({ page }) => {
    const e = target();
    await page.goto("/expenses");
    await page.waitForLoadState("networkidle");
    await page.getByRole("link", { name: "View Milking machine service" }).click();
    await expect(page).toHaveURL(new RegExp(`/expenses/${e.id}$`));
    const details = page.getByRole("region", { name: "Details" });
    for (const text of ["₹2,000", "Repairs & maintenance", "Milk", "Added by", "Entered on"]) await expect(details).toContainText(text);
    await expect(page.getByRole("region", { name: "Bill" })).toContainText(e.bill ? "Attached" : "Pending");

    await page.getByRole("link", { name: "Edit Milking machine service" }).click();
    await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${e.date.slice(0, 7)}&edit=${e.id}$`));
    await expect(editForm(page)).toBeVisible();
  });

  test("an expense's page shows its bill photo", async ({ page }) => {
    await page.goto("/expenses");
    await fillExpense(page, { amount: "300", description: "Photo bill" });
    await page.getByLabel("Bill / receipt").setInputFiles({ name: "r.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(formMessage(page)).toHaveText("Expense of ₹300 saved.");
    const saved = byDescription("Photo bill")!;
    await page.goto(`/expenses/${saved.id}`);
    const img = page.getByRole("img", { name: "Bill for Photo bill" });
    await expect(img).toHaveAttribute("src", `/expenses/bill/${saved.id}`);
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(1);
  });

  test("Update expense saves the changes and goes back to the list", async ({ page }) => {
    const e = target();
    await page.goto(`/expenses?edit=${e.id}`);
    await fillExpense(page, { amount: "2750", category: "Other", section: "Goats", description: "Milking machine service + parts" });
    await page.getByRole("button", { name: "Update expense" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
    await expect(addForm(page)).toBeVisible();

    const r = row(page, "Milking machine service + parts");
    await expect(r.getByRole("cell").nth(2)).toHaveText("Other");
    await expect(r.getByRole("cell").nth(3)).toHaveText("Goats");
    await expect(r.getByRole("cell").nth(6)).toHaveText("₹2,750");
    const saved = readFarm().expenses.find((x) => x.id === e.id)!;
    expect(saved).toMatchObject({ amount: 2750, category: "Other", section: "goats", description: "Milking machine service + parts", date: e.date });
  });

  test("an edit that fails validation stays open with the message", async ({ page }) => {
    const e = target();
    await page.goto(`/expenses?edit=${e.id}`);
    await page.getByLabel("Description", { exact: true }).fill("  ");
    await page.getByRole("button", { name: "Update expense" }).click();
    await expect(editForm(page).locator("p[aria-live=polite]")).toHaveText("Please fill in description.");
    expect(readFarm().expenses.find((x) => x.id === e.id)!.description).toBe("Milking machine service");
  });

  test("attaching a bill while editing, then replacing it, removes the old file", async ({ page }) => {
    const e = target();
    await page.goto(`/expenses?edit=${e.id}`);
    await page.getByLabel("Bill / receipt (pending — attach now)").setInputFiles({ name: "service.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("button", { name: "Update expense" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
    await expect(row(page, "Milking machine service").getByRole("link", { name: /^Bill for/ })).toHaveText("Attached");
    const first = readFarm().expenses.find((x) => x.id === e.id)!.bill!;
    expect(existsSync(path.join(UPLOADS, first.file))).toBe(true);

    await page.goto(`/expenses?edit=${e.id}`);
    await page.getByLabel("Bill / receipt (attached — choose a file to replace it)").setInputFiles({ name: "service.pdf", mimeType: "application/pdf", buffer: PDF });
    await page.getByRole("button", { name: "Update expense" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
    const second = readFarm().expenses.find((x) => x.id === e.id)!.bill!;
    expect(second).toMatchObject({ name: "service.pdf", type: "application/pdf" });
    expect(existsSync(path.join(UPLOADS, second.file))).toBe(true);
    expect(existsSync(path.join(UPLOADS, first.file))).toBe(false);
  });

  test("editing without choosing a file keeps the bill", async ({ page }) => {
    const e = target();
    updateFarm((db) => {
      db.expenses.find((x) => x.id === e.id)!.bill = { file: "kept.png", name: "kept.png", type: "image/png" };
    });
    await page.goto(`/expenses?edit=${e.id}`);
    await page.getByLabel("Amount (₹)").fill("2100");
    await page.getByRole("button", { name: "Update expense" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
    expect(readFarm().expenses.find((x) => x.id === e.id)!.bill).toMatchObject({ file: "kept.png" });
  });

  test("deletes an expense and its bill", async ({ page }) => {
    // Give it a bill first, through the form.
    const e = target();
    await page.goto(`/expenses?edit=${e.id}`);
    await page.getByLabel("Bill / receipt (pending — attach now)").setInputFiles({ name: "service.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("button", { name: "Update expense" }).click();
    await expect(page).toHaveURL(/\/expenses$/);
    const file = readFarm().expenses.find((x) => x.id === e.id)!.bill!.file;
    const spentBefore = sum(monthExpenses(thisMonth()).map((x) => x.amount));

    await page.goto(`/expenses?edit=${e.id}`);
    await page.getByTitle("Delete this expense", { exact: true }).click();
    await expect(page.getByText(`Delete “Milking machine service” (${R(e.amount)}) and its bill? It also comes off Profit & Loss.`)).toBeVisible();
    await page.getByRole("button", { name: "Yes, delete it" }).click();

    await expect(page).toHaveURL(/\/expenses$/);
    await expect(row(page, "Milking machine service")).toHaveCount(0);
    await expect(stat(page, "Spent this month")).toHaveText(R(spentBefore - e.amount));
    expect(readFarm().expenses.find((x) => x.id === e.id)).toBeUndefined();
    expect(existsSync(path.join(UPLOADS, file))).toBe(false);
  });

  test("deleting from an earlier month goes back to that month", async ({ page }) => {
    const last = prevMonth(thisMonth());
    const e = monthExpenses(last).find((x) => !x.salaryPaymentId)!;
    await page.goto(`/expenses?month=${last}`);
    await page.getByRole("link", { name: `Edit ${e.description}` }).click();
    await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${last}&edit=${e.id}$`));
    await page.getByTitle("Delete this expense", { exact: true }).click();
    await page.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(page).toHaveURL(new RegExp(`/expenses\\?month=${last}$`));
    expect(readFarm().expenses.find((x) => x.id === e.id)).toBeUndefined();
  });
});

test.describe("Expenses: bills", () => {
  test.beforeAll(() => resetFarm());

  test("an expense without a bill gives 404", async ({ page }) => {
    const e = monthExpenses(thisMonth()).find((x) => !x.bill)!;
    const res = await page.request.get(`/expenses/bill/${e.id}`);
    expect(res.status()).toBe(404);
    expect(await res.text()).toBe("No bill for this expense.");
  });

  test("an unknown expense gives 404", async ({ page }) => {
    expect((await page.request.get("/expenses/bill/does-not-exist")).status()).toBe(404);
  });

  test("a bill whose file is missing gives 404", async ({ page }) => {
    const e = monthExpenses(thisMonth()).find((x) => !x.salaryPaymentId)!;
    updateFarm((db) => {
      db.expenses.find((x) => x.id === e.id)!.bill = { file: "gone.png", name: "gone.png", type: "image/png" };
    });
    const res = await page.request.get(`/expenses/bill/${e.id}`);
    expect(res.status()).toBe(404);
    expect(await res.text()).toBe("The bill file is missing.");
    resetFarm();
  });
});

test.describe("Expenses: PDF report", () => {
  test.beforeEach(() => resetFarm());

  const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
  /** The report's expense lines: the ones that start with a date. */
  const expenseLines = (lines: string[]) => lines.filter((l) => /^\d{1,2} [A-Z][a-z]{2} \|/.test(l));
  async function report(page: Page, month = thisMonth()) {
    const res = await page.request.get(`/expenses/report?month=${month}`);
    return { res, lines: await pdfLines(await res.body()) };
  }

  test("Download report saves this month's PDF", async ({ page }) => {
    await page.goto("/expenses");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download report" }).click()]);
    expect(download.suggestedFilename()).toBe(`expenses-${thisMonth()}.pdf`);
  });

  test("the PDF lists the month's expenses, oldest first, with a total", async ({ page }) => {
    const month = thisMonth();
    const { res, lines } = await report(page, month);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    expect(res.headers()["content-disposition"]).toBe(`attachment; filename="expenses-${month}.pdf"`);
    expect(await pdfTitle(await res.body())).toBe(`Expenses · ${monthName(month)}`);

    expect(lines).toContain("Expenses");
    expect(lines).toContain(monthName(month));
    expect(lines).toContain("Date | Description | Category | For | Added by | Bill | Amount");
    const list = monthExpenses(month);
    const rows = expenseLines(lines);
    expect(rows).toHaveLength(list.length);
    const oldestFirst = [...list].sort((a, b) => a.date.localeCompare(b.date));
    expect(rows.map((r) => r.split(" | ")[0])).toEqual(oldestFirst.map((e) => short(e.date)));

    expect(rows).toContain(`${short(todayISO())} | Cattle feed — 20 bags | Feed & fodder | Milk | Farm Owner | Pending | ₹8,600`);
    const total = sum(list.map((e) => e.amount));
    expect(lines).toContain(`Total | ${inr(total)}`);
    expect(lines).toContain(`Total spent | Entries | Bills pending`);
    expect(lines).toContain(`${inr(total)} | ${list.length} | ${list.filter((e) => !e.bill).length}`);
  });

  test("text is shown as typed, and a long description wraps onto more lines", async ({ page }) => {
    const long = "Repairs to the cattle shed roof and the water tank";
    const huge = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" ");
    updateFarm((db) => {
      const owner = db.users.find((u) => u.role === "authority")!.id;
      const add = (id: string, description: string): Expense => ({ id, date: todayISO(), category: "Other", section: "farm", description, amount: 10, addedBy: owner });
      db.expenses.push(add("e2e-formula", '=HYPERLINK("x")'), add("e2e-long", long), add("e2e-huge", huge));
    });
    const { lines } = await report(page);
    expect(expenseLines(lines).some((r) => r.includes('| =HYPERLINK("x") |'))).toBe(true);

    // Every word of the long description is there, over two lines.
    const at = lines.findIndex((l) => l.includes("| Repairs to the"));
    expect(`${lines[at]!.split(" | ")[1]} ${lines[at + 1]!.split(" | ")[0]}`).toBe(long);
    // Very long text stops after three lines with "…".
    const hugeAt = lines.findIndex((l) => l.includes("| word0 "));
    expect(lines[hugeAt + 2]).toMatch(/…$/);
    expect(lines.join(" ")).not.toContain("word39");
  });

  test("an attached bill shows as Attached", async ({ page }) => {
    updateFarm((db) => {
      db.expenses.find((e) => e.description === "Cattle feed — 20 bags")!.bill = { file: "x.png", name: "x.png", type: "image/png" };
    });
    const row = expenseLines((await report(page)).lines).find((r) => r.includes("Cattle feed — 20 bags"))!;
    expect(row.split(" | ")[5]).toBe("Attached");
  });

  test("a long month runs onto more pages, with the column names on each", async ({ page }) => {
    updateFarm((db) => {
      const owner = db.users.find((u) => u.role === "authority")!.id;
      for (let i = 0; i < 60; i++) db.expenses.push({ id: `e2e-many-${i}`, date: todayISO(), category: "Other", section: "farm", description: `Item ${i}`, amount: 1, addedBy: owner });
    });
    const { lines } = await report(page);
    const pages = Number(/Page 1 of (\d+)/.exec(lines.join("\n"))![1]);
    expect(pages).toBeGreaterThan(1);
    expect(lines.filter((l) => l === "Date | Description | Category | For | Added by | Bill | Amount")).toHaveLength(pages);
    expect(expenseLines(lines)).toHaveLength(monthExpenses(thisMonth()).length);
  });

  test("an earlier month's report, and bad or future months fall back to this month", async ({ page }) => {
    const last = prevMonth(thisMonth());
    const { res, lines } = await report(page, last);
    expect(res.headers()["content-disposition"]).toContain(`expenses-${last}.pdf`);
    expect(expenseLines(lines)).toHaveLength(monthExpenses(last).length);

    for (const bad of ["nonsense", "2026-13", addDays(`${thisMonth()}-01`, 40).slice(0, 7)]) {
      const r = await page.request.get(`/expenses/report?month=${bad}`);
      expect(r.headers()["content-disposition"], bad).toContain(`expenses-${thisMonth()}.pdf`);
    }
  });
});
