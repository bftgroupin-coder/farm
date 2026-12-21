import { expect, test, type Page } from "@playwright/test";
import { addDays, readFarm, resetFarm, todayISO, updateFarm, freshFarmForEachFile } from "./support/farm";

/*
 * Goat batches (/goats). The demo farm has:
 *   Batch 2 (bought 75 days ago, newest so shown first): G001–G005, all on the farm, ₹14,000, 90 kg.
 *   Batch 1 (bought 120 days ago): G006, sold for ₹4,600 (bought ₹2,600, profit +₹2,000).
 */

freshFarmForEachFile();
test.beforeEach(() => resetFarm());

const batchId = (name: string) => readFarm().goatBatches.find((b) => b.name === name)!.id;
const goat = (tag: string) => readFarm().goats.find((g) => g.tag === tag);

async function openBatch(page: Page, name: string) {
  await page.goto(`/goats?batch=${batchId(name)}`);
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${name}`) })).toBeVisible();
}

const buyForm = (page: Page) => page.getByRole("form", { name: "Buy goats" });
const goatsTable = (page: Page) => page.locator("table").first();
const goatRow = (page: Page, tag: string) => goatsTable(page).locator("tbody tr", { has: page.getByRole("cell", { name: tag, exact: true }) });
const kpi = (page: Page, label: string) => page.locator(".card", { has: page.getByText(label, { exact: true }) }).first();

/** Paste text into a cell the way a spreadsheet / WhatsApp copy would. */
async function paste(page: Page, label: string, text: string) {
  await page.getByLabel(label).evaluate((el, t) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", t);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

test.describe("Demo data", () => {
  test("shows the totals, batches and goats of the demo farm", async ({ page }) => {
    await page.goto("/goats");
    await expect(page).toHaveTitle(/Goat batches/);
    await expect(page.getByRole("heading", { level: 1, name: "Goat batches" })).toBeVisible();
    await expect(page.getByText("2 batches · 5 goats on farm")).toBeVisible();

    await expect(kpi(page, "Goats bought")).toContainText("6");
    await expect(kpi(page, "Goats sold")).toContainText("₹4,600 received");
    await expect(kpi(page, "On farm now")).toContainText("90 kg when bought");
    await expect(kpi(page, "Money in goats on farm")).toContainText("₹14,000");
    await expect(kpi(page, "Profit on goats sold")).toContainText("+₹2,000");

    const nav = page.getByRole("navigation", { name: "Batches" });
    const b2 = nav.getByRole("link", { name: /Batch 2/ });
    const b1 = nav.getByRole("link", { name: /Batch 1/ });
    await expect(b2).toHaveAttribute("aria-current", "page");
    await expect(b2).toContainText("On farm");
    await expect(b2).toContainText("5 goats · 90 kg");
    await expect(b2).toContainText("No sales yet");
    await expect(b1).toContainText("Fully sold");
    await expect(b1).toContainText("Profit on 1 sold +₹2,000");

    // Newest batch is open: its goats, in tag order.
    await expect(page.getByRole("heading", { name: "Goats in Batch 2" })).toBeVisible();
    const tags = await goatsTable(page).locator("tbody tr td:nth-child(2)").allTextContents();
    expect(tags).toEqual(["G001", "G002", "G003", "G004", "G005"]);
    await expect(goatRow(page, "G003")).toContainText("20 kg");
    await expect(goatRow(page, "G003")).toContainText("₹3,000");
    await expect(goatRow(page, "G003")).toContainText("75 days");
    await expect(page.getByText("No goats sold from this batch yet.")).toBeVisible();
  });

  test("opening a sold-out batch shows its sale and profit, and it can't be deleted", async ({ page }) => {
    await page.goto("/goats");
    await page.getByRole("navigation", { name: "Batches" }).getByRole("link", { name: /Batch 1/ }).click();
    await expect(page).toHaveURL(new RegExp(`batch=${batchId("Batch 1")}`));
    const summary = page.getByRole("region", { name: "Batch 1 summary" });
    await expect(summary).toContainText("Fully sold");
    await expect(summary).toContainText("Profit on goats sold");
    await expect(summary).toContainText("+₹2,000");
    await expect(summary).toContainText("1 of 1 sold");
    await expect(summary).toContainText("days held");

    const g006 = goatRow(page, "G006");
    await expect(g006).toContainText("Sold");
    await expect(g006).toContainText("23 kg");
    await expect(g006).toContainText("+7 kg");
    await expect(g006).toContainText("Local trader");

    const sales = page.getByRole("region", { name: "Sales from Batch 1" });
    await expect(sales.getByRole("row")).toHaveCount(2);
    await expect(sales).toContainText("1 goat");
    await expect(sales).toContainText("110 days after purchase");
    await expect(page.getByTitle(/^Delete Batch/)).toHaveCount(0);
  });
});

test.describe("Buying goats", () => {
  test("a new batch from the table, with suggested IDs, live totals and a saved message", async ({ page }) => {
    await page.goto("/goats");
    await page.getByRole("link", { name: "+ New batch" }).click();
    const form = buyForm(page);
    await expect(page.getByRole("heading", { name: "New batch" })).toBeVisible();
    await expect(form.getByLabel("Batch name")).toHaveValue("Batch 3");
    await expect(form.getByLabel("Purchase date")).toHaveValue(todayISO());
    await expect(form.getByRole("tab", { name: "Table (many goats)" })).toHaveAttribute("aria-selected", "true");
    await expect(form.getByLabel("Row 1 goat ID")).toHaveAttribute("placeholder", "G007");

    await form.getByLabel("Bought from").fill("Sunday market");
    await form.getByLabel("Row 1 weight in kg").fill("10");
    await form.getByLabel("Row 1 purchase price").fill("2000");
    await form.getByLabel("Row 2 weight in kg").fill("15");
    await form.getByLabel("Row 2 purchase price").fill("3000");
    await form.getByLabel("Row 3 weight in kg").fill("15");
    await form.getByLabel("Row 3 purchase price").fill("4000");
    await expect(form.getByLabel("Row 1 goat ID")).toHaveValue("G007");
    await expect(form.getByLabel("Row 2 goat ID")).toHaveValue("G008");
    await expect(form.getByLabel("Row 3 goat ID")).toHaveValue("G009");
    // Row 4 has no data, so it stays empty and is skipped.
    await expect(form.getByLabel("Row 4 goat ID")).toHaveValue("");

    const totals = form.locator("dl");
    await expect(totals).toContainText("3");
    await expect(totals).toContainText("40 kg");
    await expect(totals).toContainText("₹9,000");
    await expect(totals).toContainText("₹225"); // 9000 / 40 per kg

    await form.getByRole("button", { name: "Save 3 goats" }).click();
    await expect(page.getByRole("status")).toHaveText("Batch 3 saved with 3 goats (₹9,000).");
    await expect(page).toHaveURL(new RegExp(`batch=${batchId("Batch 3")}`));
    await expect(page.getByText("3 batches · 8 goats on farm")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Batches" }).getByRole("link", { name: /Batch 3/ })).toHaveAttribute("aria-current", "page");

    const db = readFarm();
    const batch = db.goatBatches.find((b) => b.name === "Batch 3")!;
    expect(batch).toMatchObject({ purchaseDate: todayISO(), seller: "Sunday market" });
    const saved = db.goats.filter((g) => g.batchId === batch.id).map((g) => [g.tag, g.purchaseWeight, g.purchasePrice, g.purchaseDate, g.seller]);
    expect(saved).toEqual([
      ["G007", 10, 2000, todayISO(), "Sunday market"],
      ["G008", 15, 3000, todayISO(), "Sunday market"],
      ["G009", 15, 4000, todayISO(), "Sunday market"],
    ]);
  });

  test("typed IDs are tidied (spaces, lower case) and the next row follows the typed one", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);
    await form.getByLabel("Row 1 goat ID").fill("a 50");
    await form.getByLabel("Row 1 weight in kg").fill("12");
    await form.getByLabel("Row 1 purchase price").fill("1,500");
    await form.getByLabel("Row 2 weight in kg").fill("13");
    await form.getByLabel("Row 2 purchase price").fill("1600");
    await expect(form.getByLabel("Row 2 goat ID")).toHaveValue("A51");
    await form.getByLabel("Purchase date").fill(addDays(todayISO(), -3));
    await form.getByRole("button", { name: "Save 2 goats" }).click();
    await expect(page.getByRole("status")).toHaveText("Batch 3 saved with 2 goats (₹3,100).");

    const db = readFarm();
    expect(db.goats.find((g) => g.tag === "A50")).toMatchObject({ purchaseWeight: 12, purchasePrice: 1500, purchaseDate: addDays(todayISO(), -3) });
    expect(db.goats.find((g) => g.tag === "A51")).toMatchObject({ purchaseWeight: 13, purchasePrice: 1600 });
  });

  test("one goat at a time into an existing batch", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("link", { name: "+ Add goats to this batch" }).click();
    await expect(page.getByRole("heading", { name: "Add goats to Batch 2" })).toBeVisible();
    const form = buyForm(page);
    await expect(form.getByText(/The goats are added to Batch 2 with its purchase date/)).toBeVisible();
    await expect(form.getByLabel("Batch name")).toHaveCount(0);

    await form.getByRole("tab", { name: "One goat at a time" }).click();
    await expect(form.getByLabel("Goat ID")).toHaveValue("G007");
    await form.getByLabel("Weight (kg)").fill("14");
    await form.getByLabel("Purchase price (₹)").fill("2100");
    await expect(form.getByText("₹150 per kg")).toBeVisible();
    await form.getByRole("button", { name: "Save goat" }).click();

    await expect(page.getByRole("status")).toHaveText("G007 added to Batch 2.");
    await expect(goatRow(page, "G007")).toBeVisible();
    const g = goat("G007")!;
    expect(g).toMatchObject({ batchId: batchId("Batch 2"), purchaseWeight: 14, purchasePrice: 2100, seller: "Weekly market" });
    expect(g.purchaseDate).toBe(readFarm().goatBatches.find((b) => b.name === "Batch 2")!.purchaseDate);
  });

  test("switching the batch select turns a new batch into adding to an existing one", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);
    const select = form.getByLabel("Batch", { exact: true });
    const label = (await select.locator("option", { hasText: "Batch 1 · bought" }).textContent())!;
    await select.selectOption({ label });
    await expect(page.getByRole("heading", { name: "Add goats to Batch 1" })).toBeVisible();
    await form.getByLabel("Row 1 weight in kg").fill("11");
    await form.getByLabel("Row 1 purchase price").fill("1800");
    await form.getByRole("button", { name: "Save goats" }).click();
    await expect(page.getByRole("status")).toHaveText("G007 added to Batch 1.");
    expect(goat("G007")!.batchId).toBe(batchId("Batch 1"));
    // Batch 1 is selling again, not fully sold.
    await expect(page.getByRole("navigation", { name: "Batches" }).getByRole("link", { name: /Batch 1/ })).toContainText("Selling");
  });

  test("pasting rows from a spreadsheet fills the table", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);
    // A synthetic paste is lost if it fires before React has hydrated the form, so retry until it lands.
    await expect(async () => {
      await paste(page, "Row 1 goat ID", "G030\t15 kg\t₹2,500\nG031\t18\t2,800\n20\t3000");
      await expect(form.getByLabel("Row 1 goat ID")).toHaveValue("G030", { timeout: 1_000 });
    }).toPass();
    await expect(form.getByLabel("Row 1 weight in kg")).toHaveValue("15");
    await expect(form.getByLabel("Row 1 purchase price")).toHaveValue("2500");
    await expect(form.getByLabel("Row 2 goat ID")).toHaveValue("G031");
    await expect(form.getByLabel("Row 2 purchase price")).toHaveValue("2800");
    // Weight and price only: the ID follows the row above.
    await expect(form.getByLabel("Row 3 goat ID")).toHaveValue("G032");
    await expect(form.getByLabel("Row 3 weight in kg")).toHaveValue("20");
    await form.getByRole("button", { name: "Save 3 goats" }).click();
    await expect(page.getByRole("status")).toHaveText("Batch 3 saved with 3 goats (₹8,300).");
    expect(["G030", "G031", "G032"].every((t) => goat(t))).toBe(true);
  });

  test("Enter moves down a row and adds one at the bottom; rows can be added and removed", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);
    const rows = form.getByRole("list", { name: "Goats" }).getByRole("listitem");
    await expect(rows).toHaveCount(5);

    await form.getByLabel("Row 5 weight in kg").fill("9");
    await form.getByLabel("Row 5 weight in kg").press("Enter");
    await expect(rows).toHaveCount(6);
    await expect(form.getByLabel("Row 6 weight in kg")).toBeFocused();

    await form.getByRole("button", { name: "+ Add row" }).click();
    await expect(rows).toHaveCount(7);
    await form.getByRole("button", { name: "+ Add 10 rows" }).click();
    await expect(rows).toHaveCount(17);

    await form.getByRole("button", { name: "Remove row 5" }).click();
    await expect(rows).toHaveCount(16);
    await expect(form.getByLabel("Row 5 weight in kg")).toHaveValue("");
  });

  test("Close hides the form", async ({ page }) => {
    await page.goto("/goats?add=new");
    await expect(buyForm(page)).toBeVisible();
    await page.getByRole("link", { name: "Close" }).click();
    await expect(buyForm(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "+ New batch" })).toBeVisible();
  });
});

test.describe("Buying goats: mistakes are caught", () => {
  async function save(page: Page) {
    await buyForm(page).getByRole("button", { name: /^Save/ }).click();
  }
  const error = (page: Page) => buyForm(page).locator("p[aria-live=polite] span");

  test("an ID already on the register is flagged and refused", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);
    await form.getByLabel("Row 1 goat ID").fill("g001");
    await form.getByLabel("Row 1 weight in kg").fill("10");
    await form.getByLabel("Row 1 purchase price").fill("2000");
    await expect(form.getByText("G001 is already on the register.")).toBeVisible();
    await save(page);
    await expect(error(page)).toHaveText("G001 is already on the register. Use a different ID.");
    expect(readFarm().goatBatches).toHaveLength(2);
  });

  test("the same ID twice in one save is flagged and refused", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);
    for (const r of [1, 2]) {
      await form.getByLabel(`Row ${r} goat ID`).fill("G050");
      await form.getByLabel(`Row ${r} weight in kg`).fill("10");
      await form.getByLabel(`Row ${r} purchase price`).fill("2000");
    }
    await expect(form.getByText("G050 is entered twice.")).toBeVisible();
    await save(page);
    await expect(error(page)).toHaveText("Row 2: G050 is entered twice.");
  });

  test("missing price, impossible weight and blank tables are refused", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);

    await save(page);
    await expect(error(page)).toHaveText("Enter at least one goat.");

    await form.getByLabel("Row 1 weight in kg").fill("10");
    await save(page);
    await expect(error(page)).toHaveText("Row 1: enter the purchase price.");

    await form.getByLabel("Row 1 weight in kg").fill("500");
    await form.getByLabel("Row 1 purchase price").fill("2000");
    await save(page);
    await expect(error(page)).toHaveText("Row 1: weight must be between 0.5 and 200.");

    await form.getByLabel("Row 1 weight in kg").fill("abc");
    await save(page);
    await expect(error(page)).toHaveText("Row 1: weight must be between 0.5 and 200.");

    await form.getByLabel("Row 1 weight in kg").fill("10");
    await form.getByLabel("Row 1 purchase price").fill("0");
    await save(page);
    await expect(error(page)).toHaveText("Row 1: purchase price must be between 1 and 1,00,00,000.");
    expect(readFarm().goats).toHaveLength(6);
  });

  test("a batch name already in use is refused", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);
    await form.getByLabel("Batch name").fill("Batch 2");
    await form.getByLabel("Row 1 weight in kg").fill("10");
    await form.getByLabel("Row 1 purchase price").fill("2000");
    await save(page);
    await expect(error(page)).toHaveText("There is already a batch called Batch 2. Choose another name.");
  });

  test("the purchase date can't be in the future", async ({ page }) => {
    await page.goto("/goats?add=new");
    const form = buyForm(page);
    await expect(form.getByLabel("Purchase date")).toHaveAttribute("max", todayISO());
    // Get past the browser's own check to make sure the server refuses it too.
    await form.getByLabel("Purchase date").evaluate((el: HTMLInputElement) => el.removeAttribute("max"));
    await form.getByLabel("Purchase date").fill(addDays(todayISO(), 2));
    await form.getByLabel("Row 1 weight in kg").fill("10");
    await form.getByLabel("Row 1 purchase price").fill("2000");
    await save(page);
    await expect(error(page)).toHaveText("Purchase date can't be in the future.");
  });

  test("one-goat mode warns about a taken ID and names the goat in errors", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("link", { name: "+ Add goats to this batch" }).click();
    const form = buyForm(page);
    await form.getByRole("tab", { name: "One goat at a time" }).click();
    await form.getByLabel("Goat ID").fill("G002");
    await expect(form.getByText("G002 is already on the register.")).toBeVisible();
    await form.getByLabel("Goat ID").fill("G070");
    await form.getByLabel("Weight (kg)").fill("0.1");
    await form.getByLabel("Purchase price (₹)").fill("100");
    await save(page);
    await expect(error(page)).toHaveText("Goat: weight must be between 0.5 and 200.");
  });
});

test.describe("Selling goats", () => {
  test("tick goats, fill amounts from a rate per kg and record the sale", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("checkbox", { name: "Sell G001" }).check();
    await page.getByRole("checkbox", { name: "Sell G002" }).check();
    const form = page.getByRole("form", { name: "Sell goats from Batch 2" });
    await expect(page.getByRole("heading", { name: "Sell 2 goats from Batch 2" })).toBeVisible();
    await expect(form.getByLabel("Sale date")).toHaveValue(todayISO());

    // Fill amounts needs every weight first.
    await form.getByLabel("Price per kg").fill("200");
    await expect(form.getByRole("button", { name: "Fill amounts" })).toBeDisabled();
    await expect(form.getByText("Enter every weight first.")).toBeVisible();

    await form.getByLabel("G001 weight at sale in kg").fill("20");
    await expect(form.getByText("Gain +5 kg")).toBeVisible();
    await form.getByLabel("G002 weight at sale in kg").fill("22.5");
    await form.getByRole("button", { name: "Fill amounts" }).click();
    await expect(form.getByLabel("G001 sale amount in rupees")).toHaveValue("4000");
    await expect(form.getByLabel("G002 sale amount in rupees")).toHaveValue("4500");

    const totals = form.locator("dl");
    await expect(totals).toContainText("42.5 kg");
    await expect(totals).toContainText("₹8,500");
    await expect(totals).toContainText("+₹3,200"); // 8500 − (2500 + 2800)

    await form.getByLabel("Sold to").fill("Ramu");
    await form.getByRole("button", { name: "Record sale of 2 goats" }).click();
    await expect(page.getByText("2 goats sold for ₹8,500.")).toBeVisible();
    await expect(form).toHaveCount(0);

    await expect(goatRow(page, "G001")).toContainText("Sold");
    await expect(goatRow(page, "G001")).toContainText("Ramu");
    await expect(goatRow(page, "G001")).toContainText("+₹1,500");
    await expect(page.getByRole("navigation", { name: "Batches" }).getByRole("link", { name: /Batch 2/ })).toContainText("Selling");
    await expect(page.getByText("2 batches · 3 goats on farm")).toBeVisible();
    const sales = page.getByRole("region", { name: "Sales from Batch 2" });
    await expect(sales).toContainText("2 goats");
    await expect(sales).toContainText("G001, G002");
    await expect(sales).toContainText("₹8,500");

    expect(goat("G001")!.sale).toMatchObject({ date: todayISO(), weight: 20, amount: 4000, buyer: "Ramu" });
    expect(goat("G002")!.sale).toMatchObject({ weight: 22.5, amount: 4500, buyer: "Ramu" });
    expect(goat("G003")!.sale).toBeUndefined();
  });

  test("a goat sold at a loss shows the loss", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("checkbox", { name: "Sell G005" }).check();
    const form = page.getByRole("form", { name: "Sell goats from Batch 2" });
    await form.getByLabel("G005 weight at sale in kg").fill("24");
    await form.getByLabel("G005 sale amount in rupees").fill("3000");
    await expect(form.locator("dl")).toContainText("−₹500");
    await form.getByRole("button", { name: "Record sale" }).click();
    await expect(page.getByText("G005 sold for ₹3,000.")).toBeVisible();
    const summary = page.getByRole("region", { name: "Batch 2 summary" });
    await expect(summary).toContainText("Loss on goats sold");
    await expect(summary).toContainText("−₹500");
  });

  test("the header box ticks every goat on the farm; Clear selection unticks them", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("checkbox", { name: "Tick all goats on the farm in the list" }).check();
    await expect(page.getByRole("heading", { name: "Sell 5 goats from Batch 2" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Untick all goats in the list" })).toBeChecked();
    await page.getByRole("button", { name: "Clear selection" }).click();
    await expect(page.getByRole("heading", { name: /^Sell / })).toHaveCount(0);
  });

  test("a sale date before the goats were bought is refused", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("checkbox", { name: "Sell G003" }).check();
    const form = page.getByRole("form", { name: "Sell goats from Batch 2" });
    await form.getByLabel("Sale date").evaluate((el: HTMLInputElement) => el.removeAttribute("min"));
    await form.getByLabel("Sale date").fill(addDays(todayISO(), -100));
    await form.getByLabel("G003 weight at sale in kg").fill("25");
    await form.getByLabel("G003 sale amount in rupees").fill("5000");
    await form.getByRole("button", { name: "Record sale" }).click();
    await expect(form.locator("p[aria-live=polite]")).toHaveText(`G003 was bought on ${addDays(todayISO(), -75)}, after this sale date.`);
    expect(goat("G003")!.sale).toBeUndefined();
  });

  test("a sale amount of zero is refused", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("checkbox", { name: "Sell G004" }).check();
    const form = page.getByRole("form", { name: "Sell goats from Batch 2" });
    await form.getByLabel("G004 weight at sale in kg").fill("15");
    await form.getByLabel("G004 sale amount in rupees").fill("0");
    await form.getByRole("button", { name: "Record sale" }).click();
    await expect(form.locator("p[aria-live=polite]")).toHaveText("G004: sale amount must be between 1 and 1,00,00,000.");
  });

  test("Undo sale puts a goat back on the farm", async ({ page }) => {
    await openBatch(page, "Batch 1");
    const row = goatRow(page, "G006");
    await row.locator("summary", { hasText: "Undo sale" }).click();
    await expect(row.getByText("Put G006 back on the farm and delete its sale?")).toBeVisible();
    await row.getByRole("button", { name: "Yes, undo sale" }).click();
    await expect(goatRow(page, "G006")).toContainText("On farm");
    await expect(page.getByRole("navigation", { name: "Batches" }).getByRole("link", { name: /Batch 1/ })).toContainText("On farm");
    expect(goat("G006")!.sale).toBeUndefined();
  });
});

test.describe("Filters inside a batch", () => {
  test("All / On farm / Sold filter the goats list", async ({ page }) => {
    updateFarm((db) => {
      db.goats.find((g) => g.tag === "G002")!.sale = { date: todayISO(), weight: 20, amount: 3500, recordedBy: "x" };
    });
    await openBatch(page, "Batch 2");
    const filters = page.getByRole("navigation", { name: "Filter goats" });
    const tags = () => goatsTable(page).locator("tbody tr td:nth-child(2)").allTextContents();

    await expect(filters.getByRole("button", { name: "All (5)" })).toHaveAttribute("aria-pressed", "true");
    await filters.getByRole("button", { name: "On farm (4)" }).click();
    await expect.poll(tags).toEqual(["G001", "G003", "G004", "G005"]);
    await filters.getByRole("button", { name: "Sold (1)" }).click();
    await expect.poll(tags).toEqual(["G002"]);
    // Nothing to tick in the Sold list.
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await filters.getByRole("button", { name: "All (5)" }).click();
    await expect.poll(tags).toHaveLength(5);
  });

  test("an empty Sold list offers to show the goats on the farm", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("button", { name: "Sold (0)" }).click();
    await expect(page.getByText("No goats sold from Batch 2 yet.", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Show goats on farm (5)" }).click();
    await expect(page.getByRole("button", { name: "On farm (5)" })).toHaveAttribute("aria-pressed", "true");
    await expect(goatsTable(page).locator("tbody tr")).toHaveCount(5);
  });
});

test.describe("Removing goats and batches", () => {
  test("Remove deletes a goat entered by mistake", async ({ page }) => {
    await openBatch(page, "Batch 2");
    const row = goatRow(page, "G005");
    await row.locator('summary[title^="Remove"]').click();
    await expect(row.getByText("Delete G005 from Batch 2?")).toBeVisible();
    await row.getByRole("button", { name: "Yes, delete" }).click();
    await expect(goatRow(page, "G005")).toHaveCount(0);
    await expect(page.getByText("2 batches · 4 goats on farm")).toBeVisible();
    expect(goat("G005")).toBeUndefined();
  });

  test("deleting a batch with no sales removes its goats and its vaccinations", async ({ page }) => {
    const id = batchId("Batch 2");
    updateFarm((db) => {
      db.goatVaccinations.push({
        id: "vac-1",
        batchId: id,
        vaccine: "PPR",
        given: { date: todayISO(), goatIds: db.goats.filter((g) => g.batchId === id).map((g) => g.id), batchSize: 5, cost: 500, expenseId: "exp-vac-1", recordedBy: "x" },
        createdBy: "x",
        createdAt: new Date().toISOString(),
      });
      db.expenses.push({ id: "exp-vac-1", date: todayISO(), category: "Veterinary & medicine", section: "goats", description: "PPR — Batch 2", amount: 500, addedBy: "x", goatVaccinationId: "vac-1" });
    });

    await openBatch(page, "Batch 2");
    await page.getByTitle("Delete Batch 2", { exact: true }).click();
    await expect(page.getByText("Delete Batch 2 and its 5 goats? Only for a batch entered by mistake.")).toBeVisible();
    await page.getByRole("button", { name: "Yes, delete Batch 2" }).click();

    await expect(page).toHaveURL(/\/goats$/);
    await expect(page.getByText("1 batch · 0 goats on farm")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Batches" }).getByRole("link")).toHaveCount(1);

    const db = readFarm();
    expect(db.goatBatches.map((b) => b.name)).toEqual(["Batch 1"]);
    expect(db.goats.map((g) => g.tag)).toEqual(["G006"]);
    expect(db.goatVaccinations).toHaveLength(0);
    expect(db.expenses.some((e) => e.id === "exp-vac-1")).toBe(false);
  });

  test("a batch with no goats says how to add some", async ({ page }) => {
    updateFarm((db) => {
      const id = db.goatBatches.find((b) => b.name === "Batch 2")!.id;
      db.goats = db.goats.filter((g) => g.batchId !== id);
    });
    await openBatch(page, "Batch 2");
    await expect(page.getByText("No goats in this batch yet. Use “Add goats to this batch” above.")).toBeVisible();
  });
});

test.describe("Empty farm", () => {
  test("with no batches the new batch form opens straight away, without Close", async ({ page }) => {
    updateFarm((db) => {
      db.goats = [];
      db.goatBatches = [];
    });
    await page.goto("/goats");
    await expect(page.getByText("0 batches · 0 goats on farm")).toBeVisible();
    await expect(page.getByRole("heading", { name: "New batch" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Close" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "+ New batch" })).toHaveCount(0);
    await expect(kpi(page, "Profit on goats sold")).toContainText("No sales yet");

    const form = buyForm(page);
    await expect(form.getByLabel("Batch name")).toHaveValue("Batch 1");
    await expect(form.getByLabel("Row 1 goat ID")).toHaveAttribute("placeholder", "G001");
    await form.getByLabel("Row 1 weight in kg").fill("10");
    await form.getByLabel("Row 1 purchase price").fill("2000");
    await form.getByRole("button", { name: "Save goats" }).click();
    await expect(page.getByRole("status")).toHaveText("Batch 1 saved with G001.");
    await expect(page.getByText("1 batch · 1 goat on farm")).toBeVisible();
  });
});

test.describe("Editing goats and batches", () => {
  test("Edit corrects a goat's ID, weight and price", async ({ page }) => {
    await openBatch(page, "Batch 2");
    const id = goat("G005")!.id;
    await page.getByRole("button", { name: "Edit G005" }).click();
    const form = page.getByRole("form", { name: "Edit G005" });
    await expect(form.getByLabel("Goat ID")).toHaveValue("G005");
    // An unsold goat has no sale fields.
    await expect(form.getByLabel("Sale amount (₹)")).toHaveCount(0);
    await form.getByLabel("Goat ID").fill("g015");
    await form.getByLabel("Weight (kg)").fill("19.5");
    await form.getByLabel("Purchase price (₹)").fill("3100");
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(form).toHaveCount(0);
    await expect(goatRow(page, "G015")).toContainText("19.5 kg");
    expect(readFarm().goats.find((g) => g.id === id)).toMatchObject({ tag: "G015", purchaseWeight: 19.5, purchasePrice: 3100 });
  });

  test("clicking a goat's row opens it for editing; Cancel closes it", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await goatRow(page, "G002").getByRole("cell", { name: "G002", exact: true }).click();
    const form = page.getByRole("form", { name: "Edit G002" });
    await expect(form).toBeVisible();
    await form.getByRole("button", { name: "Cancel" }).click();
    await expect(form).toHaveCount(0);
  });

  test("an ID already on the register is refused", async ({ page }) => {
    await openBatch(page, "Batch 2");
    await page.getByRole("button", { name: "Edit G005" }).click();
    const form = page.getByRole("form", { name: "Edit G005" });
    await form.getByLabel("Goat ID").fill("G001");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form.locator("p[aria-live=polite]")).toHaveText("G001 is already on the register. Use a different ID.");
    expect(goat("G005")).toBeTruthy();
  });

  test("a sold goat's sale can be corrected", async ({ page }) => {
    await openBatch(page, "Batch 1");
    await page.getByRole("button", { name: "Edit G006" }).click();
    const form = page.getByRole("form", { name: "Edit G006" });
    await form.getByLabel("Sale amount (₹)").fill("5000");
    await form.getByLabel("Sold to (optional)").fill("Market trader");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form).toHaveCount(0);
    expect(goat("G006")!.sale).toMatchObject({ amount: 5000, buyer: "Market trader" });
    await expect(goatRow(page, "G006")).toContainText("₹5,000");
  });

  test("Edit batch renames it and moves its purchase date; its goats follow", async ({ page }) => {
    await openBatch(page, "Batch 2");
    const newDate = addDays(todayISO(), -70);
    await page.getByRole("button", { name: "Edit Batch 2" }).click();
    const form = page.getByRole("form", { name: "Edit Batch 2" });
    await form.getByLabel("Batch name").fill("Spring batch");
    await form.getByLabel("Purchase date").fill(newDate);
    await form.getByLabel("Bought from (optional)").fill("Ramesh");
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByRole("heading", { level: 2, name: /^Spring batch/ })).toBeVisible();
    const db = readFarm();
    const batch = db.goatBatches.find((b) => b.name === "Spring batch")!;
    expect(batch).toMatchObject({ purchaseDate: newDate, seller: "Ramesh" });
    expect(db.goats.filter((g) => g.batchId === batch.id).every((g) => g.purchaseDate === newDate)).toBe(true);
  });

  test("a batch can't be dated after one of its sales, or take another batch's name", async ({ page }) => {
    await openBatch(page, "Batch 1");
    await page.getByRole("button", { name: "Edit Batch 1" }).click();
    const form = page.getByRole("form", { name: "Edit Batch 1" });
    await form.getByLabel("Purchase date").fill(todayISO());
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form.locator("p[aria-live=polite]")).toContainText("must have been bought on or before then");

    await form.getByLabel("Purchase date").fill(readFarm().goatBatches.find((b) => b.name === "Batch 1")!.purchaseDate);
    await form.getByLabel("Batch name").fill("Batch 2");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form.locator("p[aria-live=polite]")).toHaveText("There is already a batch called Batch 2. Choose another name.");
  });
});
