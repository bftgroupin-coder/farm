import { expect, test, type Page } from "@playwright/test";
import { addDays, formMessage, readFarm, resetFarm, todayISO, updateFarm, freshFarmForEachFile } from "./support/farm";
import { pdfLines } from "./support/pdf-text";

freshFarmForEachFile();

/* ── Same formatting as src/lib/format.ts and src/lib/dates.ts ── */
const L = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString("en-IN")} L`;
const R = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Litres produced, supplied and supply income between two dates, from the saved data. */
function totals(from: string, to: string) {
  const db = readFarm();
  const inRange = (d: string) => d >= from && d <= to;
  const milk = db.milk.filter((m) => inRange(m.date));
  const supply = db.supply.filter((s) => inRange(s.date));
  return {
    produced: sum(milk.map((m) => m.litres)),
    morning: sum(milk.filter((m) => m.session === "Morning").map((m) => m.litres)),
    evening: sum(milk.filter((m) => m.session === "Evening").map((m) => m.litres)),
    supplied: sum(supply.map((s) => s.litres)),
    income: sum(supply.map((s) => s.litres * s.rate)),
  };
}

/** The value of one summary tile, found by its label. */
function kpi(page: Page, label: string) {
  return page
    .getByRole("region", { name: "Summary" })
    .locator(".card")
    .filter({ has: page.locator("span", { hasText: new RegExp(`^${label}$`) }) })
    .locator("span")
    .nth(1);
}

const form = (page: Page) => page.getByRole("form", { name: "Record milk" });
const dailyTable = (page: Page) => page.getByRole("region", { name: "Daily records" }).getByRole("table");

/** Lets the browser send a value its own validation would block, to test the server's check. */
async function dropBrowserLimit(page: Page, id: string, attr: string) {
  await page.locator(`#${id}`).evaluate((el, a) => el.removeAttribute(a), attr);
}

test.describe("Milk Production: summary and records", () => {
  test.beforeAll(() => resetFarm());

  test("shows the last 7 days by default with totals from the saved records", async ({ page }) => {
    const today = todayISO();
    const t = totals(addDays(today, -6), today);
    await page.goto("/milk");
    await expect(page).toHaveTitle(/Milk Production/);
    await expect(page.getByRole("heading", { name: "Milk Production", level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "Week" })).toHaveAttribute("aria-current", "page");

    await expect(kpi(page, "Produced")).toHaveText(L(t.produced));
    await expect(kpi(page, "Supplied")).toHaveText(L(t.supplied));
    await expect(kpi(page, "Supply income")).toHaveText(R(t.income));
    await expect(page.getByRole("region", { name: "Summary" })).toContainText(`${Math.round((t.supplied / t.produced) * 100)}% of production`);
    // 6 cows are milking in the demo herd.
    await expect(page.getByRole("region", { name: "Summary" })).toContainText("Per day · 6 milking cows");

    // One row per day plus the header and the total row.
    await expect(dailyTable(page).locator("tbody tr")).toHaveCount(7);
    const foot = dailyTable(page).locator("tfoot tr");
    await expect(foot).toContainText(L(t.produced));
    await expect(foot).toContainText(R(t.income));
  });

  test("today's row shows morning, evening, buyer and amount", async ({ page }) => {
    const today = todayISO();
    const t = totals(today, today);
    await page.goto("/milk");
    const row = dailyTable(page).getByRole("row").filter({ has: page.getByRole("link", { name: `${shortDate(today)}: show entries` }) });
    await expect(row.getByRole("link", { name: `${shortDate(today)}: show entries` })).toHaveText("Today");
    await expect(row.getByRole("cell").nth(0)).toHaveText(L(t.morning));
    await expect(row.getByRole("cell").nth(1)).toHaveText(L(t.evening));
    await expect(row.getByRole("cell").nth(2)).toHaveText(L(t.produced));
    await expect(row.getByRole("cell").nth(3)).toHaveText("Dairy collection centre");
    await expect(row.getByRole("cell").nth(4)).toHaveText(L(t.supplied));
    await expect(row.getByRole("cell").nth(5)).toHaveText(R(t.income));
  });

  test("the Today and Month tabs change the period", async ({ page }) => {
    const today = todayISO();
    await page.goto("/milk");
    const periods = page.getByRole("navigation", { name: "Period" });

    await periods.getByRole("link", { name: "Today" }).click();
    await expect(page).toHaveURL(/\/milk\?period=today$/);
    await expect(periods.getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page");
    await expect(kpi(page, "Produced")).toHaveText(L(totals(today, today).produced));
    await expect(dailyTable(page).locator("tbody tr")).toHaveCount(1);
    // A single day has no total row.
    await expect(dailyTable(page).locator("tfoot")).toHaveCount(0);

    await periods.getByRole("link", { name: "Month" }).click();
    await expect(page).toHaveURL(/\/milk\?period=month$/);
    const month = totals(`${today.slice(0, 7)}-01`, today);
    await expect(kpi(page, "Produced")).toHaveText(L(month.produced));
    await expect(kpi(page, "Supply income")).toHaveText(R(month.income));
    await expect(page.getByRole("region", { name: "Summary" })).toContainText(`${monthName(today.slice(0, 7))} so far`);
    await expect(dailyTable(page).locator("tbody tr")).toHaveCount(Number(today.slice(8, 10)));

    await periods.getByRole("link", { name: "Week" }).click();
    await expect(page).toHaveURL(/\/milk$/);
  });

  test("an unknown period falls back to the week", async ({ page }) => {
    await page.goto("/milk?period=year");
    await expect(page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "Week" })).toHaveAttribute("aria-current", "page");
  });

  test("clicking a day opens its entries, and Close hides them", async ({ page }) => {
    const today = todayISO();
    const yesterday = addDays(today, -1);
    await page.goto("/milk");
    await page.getByRole("link", { name: `${shortDate(yesterday)}: show entries` }).click();
    await expect(page).toHaveURL(new RegExp(`day=${yesterday}`));

    const entries = page.getByRole("region", { name: `Entries on ${shortDate(yesterday)}` });
    await expect(entries.getByRole("heading", { name: `Entries · ${shortDate(yesterday)}` })).toBeVisible();
    const t = totals(yesterday, yesterday);
    await expect(entries).toContainText(`Morning milking · ${L(t.morning)}`);
    await expect(entries).toContainText(`Evening milking · ${L(t.evening)}`);
    await expect(entries).toContainText(`Supply to Dairy collection centre · ${L(t.supplied)}`);
    await expect(entries).toContainText("recorded by Suresh M.");
    await expect(entries).toContainText("Fat 4.1% · SNF 8.5%");

    // The form follows the picked day.
    await expect(page.getByLabel("Date")).toHaveValue(yesterday);

    await entries.getByRole("link", { name: "Close" }).click();
    await expect(entries).toHaveCount(0);
    await expect(page).toHaveURL(/\/milk$/);
  });

  test("a future day in the URL is ignored", async ({ page }) => {
    await page.goto(`/milk?day=${addDays(todayISO(), 3)}`);
    await expect(page.getByRole("region", { name: /^Entries on/ })).toHaveCount(0);
  });

  test("shows an empty message for a period with no records", async ({ page }) => {
    const today = todayISO();
    updateFarm((db) => {
      db.milk = db.milk.filter((m) => m.date !== today);
      db.supply = db.supply.filter((s) => s.date !== today);
    });
    await page.goto("/milk?period=today");
    await expect(page.getByText("No milk recorded in this period yet (Today).")).toBeVisible();
    await expect(kpi(page, "Produced")).toHaveText("0 L");
    await expect(kpi(page, "Avg per cow")).toHaveText("—");
    resetFarm();
  });
});

test.describe("Milk Production: Record milk form", () => {
  test.beforeEach(() => resetFarm());

  test("starts on today, the next session, and the last buyer and rate", async ({ page }) => {
    await page.goto("/milk");
    await expect(page.getByLabel("Date")).toHaveValue(todayISO());
    await expect(page.getByLabel("Date")).toHaveAttribute("max", todayISO());
    // Today's morning milk is already in, so Evening is next.
    await expect(page.getByLabel("Session")).toHaveValue("Evening");
    await expect(page.getByLabel("Supplied to")).toHaveValue("Dairy collection centre");
    await expect(page.getByLabel("Rate per litre (₹)")).toHaveValue("44");
  });

  test("starts on Morning for a day with no milk yet", async ({ page }) => {
    const today = todayISO();
    updateFarm((db) => {
      db.milk = db.milk.filter((m) => m.date !== today);
    });
    await page.goto("/milk");
    await expect(page.getByLabel("Session")).toHaveValue("Morning");
  });

  test("saves a milking and a supply together", async ({ page }) => {
    const day = addDays(todayISO(), -200); // before the demo data starts
    await page.goto("/milk");
    await page.getByLabel("Date").fill(day);
    await page.getByLabel("Session").selectOption("Morning");
    await page.getByLabel("Litres collected").fill("12.5");
    await page.getByLabel("Fat %").fill("4.2");
    await page.getByLabel("SNF %").fill("8.6");
    await page.getByLabel("Litres supplied").fill("10");
    await page.getByLabel("Rate per litre (₹)").fill("45");
    await page.getByRole("button", { name: "Save entry" }).click();

    await expect(form(page).locator("p[aria-live=polite]")).toHaveText(
      `Morning milking of 12.5 L and supply of 10 L to Dairy collection centre saved for ${shortDate(day)}.`,
    );
    const db = readFarm();
    expect(db.milk.filter((m) => m.date === day)).toEqual([expect.objectContaining({ session: "Morning", litres: 12.5, fat: 4.2, snf: 8.6 })]);
    expect(db.supply.filter((s) => s.date === day)).toEqual([expect.objectContaining({ buyer: "Dairy collection centre", litres: 10, rate: 45 })]);
    expect(db.milk.find((m) => m.date === day)!.recordedBy).toBe(db.users.find((u) => u.role === "authority")!.id);

    // A saved entry clears the form for the next one.
    await expect(page.getByLabel("Litres collected")).toHaveValue("");
    await expect(page.getByLabel("Litres supplied")).toHaveValue("");
  });

  test("saves only a supply to a new buyer", async ({ page }) => {
    const day = addDays(todayISO(), -201);
    await page.goto("/milk");
    await page.getByLabel("Date").fill(day);
    await page.getByLabel("Supplied to").fill("Hotel Annapoorna");
    await page.getByLabel("Litres supplied").fill("25");
    await page.getByLabel("Rate per litre (₹)").fill("50");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(formMessage(page)).toHaveText(`Supply of 25 L to Hotel Annapoorna saved for ${shortDate(day)}.`);
    expect(readFarm().milk.filter((m) => m.date === day)).toHaveLength(0);
    expect(readFarm().supply.filter((s) => s.date === day)).toEqual([expect.objectContaining({ buyer: "Hotel Annapoorna", litres: 25, rate: 50 })]);
  });

  // The rate box comes pre-filled with the last buyer's rate; a milking on its own must still save.
  test("saves only a milking, leaving the pre-filled supply rate alone", async ({ page }) => {
    const day = addDays(todayISO(), -202);
    await page.goto("/milk");
    await expect(page.getByLabel("Rate per litre (₹)")).not.toHaveValue("");
    await page.getByLabel("Date").fill(day);
    await page.getByLabel("Session").selectOption("Evening");
    await page.getByLabel("Litres collected").fill("180");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(formMessage(page)).toHaveText(`Evening milking of 180 L saved for ${shortDate(day)}.`);
    expect(readFarm().milk.filter((m) => m.date === day)).toEqual([expect.objectContaining({ session: "Evening", litres: 180 })]);
    expect(readFarm().milk.find((m) => m.date === day)!.fat).toBeUndefined();
    expect(readFarm().milk.find((m) => m.date === day)!.snf).toBeUndefined();
    expect(readFarm().supply.filter((s) => s.date === day)).toHaveLength(0);
  });

  test("picking a buyer used before fills in their last rate", async ({ page }) => {
    updateFarm((db) => {
      db.supply.push({ id: "e2e-hotel", date: addDays(todayISO(), -30), buyer: "Hotel Annapoorna", litres: 20, rate: 52, recordedBy: db.users[0]!.id });
    });
    await page.goto("/milk");
    await page.getByLabel("Supplied to").fill("hotel annapoorna");
    await expect(page.getByLabel("Rate per litre (₹)")).toHaveValue("52");
    await page.getByLabel("Supplied to").fill("Dairy collection centre");
    await expect(page.getByLabel("Rate per litre (₹)")).toHaveValue("44");
  });

  test("refuses a second milking for the same session and day", async ({ page }) => {
    const today = todayISO();
    const morning = readFarm().milk.find((m) => m.date === today && m.session === "Morning")!;
    await page.goto("/milk");
    await page.getByLabel("Session").selectOption("Morning");
    await page.getByLabel("Litres collected").fill("99");
    await page.getByLabel("Rate per litre (₹)").fill("");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(formMessage(page)).toHaveText(
      `Morning milk for ${shortDate(today)} is already recorded (${L(morning.litres)}). Delete that entry first to replace it.`,
    );
    // A refused entry keeps what was typed.
    await expect(page.getByLabel("Litres collected")).toHaveValue("99");
    expect(readFarm().milk.filter((m) => m.date === today && m.session === "Morning")).toHaveLength(1);
  });

  const invalid: { name: string; fill: Record<string, string>; error: string }[] = [
    { name: "an empty form", fill: { "Rate per litre (₹)": "" }, error: "Enter the litres collected, the litres supplied, or both." },
    { name: "fat % without litres", fill: { "Fat %": "4", "Rate per litre (₹)": "" }, error: "Enter the litres collected along with the fat %." },
    { name: "SNF % without litres", fill: { "SNF %": "8.5", "Rate per litre (₹)": "" }, error: "Enter the litres collected along with the SNF %." },
    { name: "litres supplied without a buyer", fill: { "Supplied to": "", "Litres supplied": "10" }, error: "Please fill in who the milk was supplied to." },
    { name: "litres supplied without a rate", fill: { "Litres supplied": "10", "Rate per litre (₹)": "" }, error: "Please enter the rate per litre." },
  ];
  for (const c of invalid) {
    test(`explains what is wrong with ${c.name}`, async ({ page }) => {
      const before = readFarm();
      await page.goto("/milk");
      await page.getByLabel("Date").fill(addDays(todayISO(), -203));
      for (const [label, value] of Object.entries(c.fill)) await page.getByLabel(label, { exact: true }).fill(value);
      await page.getByRole("button", { name: "Save entry" }).click();
      await expect(formMessage(page)).toHaveText(c.error);
      const after = readFarm();
      expect(after.milk).toHaveLength(before.milk.length);
      expect(after.supply).toHaveLength(before.supply.length);
    });
  }

  test("the server refuses a future date even if the browser lets it through", async ({ page }) => {
    await page.goto("/milk");
    await dropBrowserLimit(page, "m-date", "max");
    await page.getByLabel("Date").fill(addDays(todayISO(), 2));
    await page.getByLabel("Litres collected").fill("10");
    await page.getByLabel("Rate per litre (₹)").fill("");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(formMessage(page)).toHaveText("You can't record milk for a future date.");
  });

  test("the server refuses fat above 15%", async ({ page }) => {
    await page.goto("/milk");
    await dropBrowserLimit(page, "m-fat", "max");
    await page.getByLabel("Date").fill(addDays(todayISO(), -204));
    await page.getByLabel("Litres collected").fill("10");
    await page.getByLabel("Fat %").fill("20");
    await page.getByLabel("Rate per litre (₹)").fill("");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(formMessage(page)).toHaveText("Fat must be a number between 0.1 and 15.");
  });

  test("the server refuses SNF above 15%", async ({ page }) => {
    await page.goto("/milk");
    await dropBrowserLimit(page, "m-snf", "max");
    await page.getByLabel("Date").fill(addDays(todayISO(), -204));
    await page.getByLabel("Litres collected").fill("10");
    await page.getByLabel("SNF %").fill("20");
    await page.getByLabel("Rate per litre (₹)").fill("");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(formMessage(page)).toHaveText("SNF must be a number between 0.1 and 15.");
  });

  test("the browser blocks a date after today", async ({ page }) => {
    await page.goto("/milk");
    await page.getByLabel("Date").fill(addDays(todayISO(), 1));
    await page.getByLabel("Litres collected").fill("10");
    await page.getByRole("button", { name: "Save entry" }).click();
    expect(await page.getByLabel("Date").evaluate((el: HTMLInputElement) => el.validity.rangeOverflow)).toBe(true);
    await expect(formMessage(page)).toBeEmpty();
  });

  test("a new entry shows up in the table and the totals", async ({ page }) => {
    const today = todayISO();
    updateFarm((db) => {
      db.milk = db.milk.filter((m) => !(m.date === today && m.session === "Evening"));
    });
    const before = totals(today, today);
    await page.goto("/milk?period=today");
    await page.getByLabel("Session").selectOption("Evening");
    await page.getByLabel("Litres collected").fill("150");
    await page.getByLabel("Rate per litre (₹)").fill("");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(formMessage(page)).toContainText("Evening milking of 150 L saved");
    await expect(kpi(page, "Produced")).toHaveText(L(before.produced + 150));
  });
});

test.describe("Milk Production: deleting entries", () => {
  test.beforeEach(() => resetFarm());

  test("deletes a milking so it can be entered again", async ({ page }) => {
    const today = todayISO();
    const morning = readFarm().milk.find((m) => m.date === today && m.session === "Morning")!;
    await page.goto(`/milk?day=${today}`);
    const entries = page.getByRole("region", { name: `Entries on ${shortDate(today)}` });
    const item = entries.getByRole("listitem").filter({ hasText: `Morning milking · ${L(morning.litres)}` });
    await item.locator('summary[title^="Delete"]').click();
    await expect(item).toContainText("Delete this milking?");
    await item.getByRole("button", { name: "Yes, delete it" }).click();

    await expect(entries.getByText(`Morning milking · ${L(morning.litres)}`)).toHaveCount(0);
    // The entry leaves the list at once; the file is written when the server answers.
    await expect.poll(() => readFarm().milk.find((m) => m.id === morning.id)).toBeUndefined();

    // With the morning gone, the form offers it again and accepts it.
    await page.goto(`/milk?day=${today}`);
    await expect(page.getByLabel("Session")).toHaveValue("Morning");
    await page.getByLabel("Litres collected").fill("205");
    await page.getByLabel("Rate per litre (₹)").fill("");
    await page.getByRole("button", { name: "Save entry" }).click();
    await expect(formMessage(page)).toContainText("Morning milking of 205 L saved");
  });

  test("deletes a supply and its income", async ({ page }) => {
    const today = todayISO();
    const supply = readFarm().supply.find((s) => s.date === today)!;
    await page.goto(`/milk?period=today&day=${today}`);
    const entries = page.getByRole("region", { name: `Entries on ${shortDate(today)}` });
    const item = entries.getByRole("listitem").filter({ hasText: "Supply to Dairy collection centre" });
    await expect(item).toContainText(`${R(supply.litres * supply.rate)} at ₹${supply.rate} / L`);
    await item.locator('summary[title^="Delete"]').click();
    await expect(item).toContainText("Its income also comes off Profit & Loss.");
    await item.getByRole("button", { name: "Yes, delete it" }).click();

    await expect(entries.getByText("Supply to Dairy collection centre")).toHaveCount(0);
    await expect(kpi(page, "Supply income")).toHaveText("₹0");
    await expect.poll(() => readFarm().supply.find((s) => s.id === supply.id)).toBeUndefined();
  });

  test("a day with nothing recorded says so", async ({ page }) => {
    const day = addDays(todayISO(), -300);
    await page.goto(`/milk?day=${day}`);
    await expect(page.getByRole("region", { name: /^Entries on/ })).toContainText("Nothing recorded on this day.");
  });
});

test.describe("Milk Production: PDF export", () => {
  test.beforeAll(() => resetFarm());

  const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  const long = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const n = (x: number) => (Math.round(x * 100) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const inr = (x: number) => "₹" + (Math.round(x * 100) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  /** The report's day lines: the ones that start with a date. */
  const dayLines = (lines: string[]) => lines.filter((l) => /^\d{1,2} [A-Z][a-z]{2} \|/.test(l));

  test("the Export link downloads the week as a PDF", async ({ page }) => {
    const today = todayISO();
    const from = addDays(today, -6);
    await page.goto("/milk");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export" }).click()]);
    expect(download.suggestedFilename()).toBe(`milk-${from}-to-${today}.pdf`);
  });

  test("the week's PDF has a title, header, one row per day and a total", async ({ page }) => {
    const today = todayISO();
    const from = addDays(today, -6);
    const res = await page.request.get("/milk/report?period=week");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    expect(res.headers()["content-disposition"]).toBe(`attachment; filename="milk-${from}-to-${today}.pdf"`);

    const lines = await pdfLines(await res.body());
    expect(lines).toContain("Milk production");
    expect(lines).toContain(`Last 7 days · ${long(from)} to ${long(today)}`);
    expect(lines).toContain("Date | Morning (L) | Evening (L) | Total (L) | Supplied to | Supplied (L) | Amount");

    const days = dayLines(lines);
    expect(days.map((r) => r.split(" | ")[0])).toEqual(Array.from({ length: 7 }, (_, i) => short(addDays(from, i))));
    const t = totals(today, today);
    expect(days[6]).toBe([short(today), n(t.morning), n(t.evening), n(t.produced), "Dairy collection centre", n(t.supplied), inr(t.income)].join(" | "));

    const week = totals(from, today);
    expect(lines).toContain(["Total", n(week.morning), n(week.evening), n(week.produced), n(week.supplied), inr(week.income)].join(" | "));
    expect(lines).toContain([`${n(week.produced)} L`, `${n(week.supplied)} L`, inr(week.income)].join(" | "));
  });

  test("the period follows the page: today and month", async ({ page }) => {
    const today = todayISO();
    const todayPdf = await pdfLines(await (await page.request.get("/milk/report?period=today")).body());
    expect(dayLines(todayPdf)).toHaveLength(1);
    expect(todayPdf).toContain(long(today));

    const res = await page.request.get("/milk/report?period=month");
    expect(res.headers()["content-disposition"]).toContain(`milk-${today.slice(0, 7)}-01-to-${today}.pdf`);
    expect(dayLines(await pdfLines(await res.body()))).toHaveLength(Number(today.slice(8, 10)));

    await page.goto("/milk?period=month");
    await expect(page.getByRole("link", { name: "Export" })).toHaveAttribute("href", "/milk/report?period=month");
  });
});

test.describe("Milk Production: quick switching", () => {
  test.beforeAll(() => resetFarm());

  test("period tabs and days open without loading the page again", async ({ page }) => {
    const today = todayISO();
    await page.goto("/milk");
    await page.waitForLoadState("networkidle");
    const pageLoads: string[] = [];
    page.on("request", (r) => {
      if (r.resourceType() === "document") pageLoads.push(r.url());
    });

    await page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "Month" }).click();
    await expect(page).toHaveURL(/\/milk\?period=month$/);
    const month = totals(`${today.slice(0, 7)}-01`, today);
    await expect(kpi(page, "Produced")).toHaveText(L(month.produced));

    await page.getByRole("link", { name: `View entries on ${shortDate(today)}` }).click();
    await expect(page).toHaveURL(new RegExp(`/milk\\?period=month&day=${today}$`));
    await expect(page.getByRole("region", { name: `Entries on ${shortDate(today)}` })).toContainText("Morning milking");

    await page.goBack();
    await expect(page).toHaveURL(/\/milk\?period=month$/);
    await expect(page.getByRole("region", { name: `Entries on ${shortDate(today)}` })).toHaveCount(0);
    expect(pageLoads).toEqual([]);
  });

  test("the milk data needs the owner to be logged in, and checks its inputs", async ({ page, playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
    expect((await anon.get("/api/milk?period=week")).status()).toBe(401);
    expect((await anon.get(`/api/milk/day?date=${todayISO()}`)).status()).toBe(401);
    await anon.dispose();
    expect((await page.request.get("/api/milk?period=year")).status()).toBe(400);
    expect((await page.request.get(`/api/milk/day?date=${addDays(todayISO(), 2)}`)).status()).toBe(400);
    expect((await page.request.get("/api/milk?period=week")).status()).toBe(200);
  });
});

test.describe("Milk Production: editing entries", () => {
  test.beforeEach(() => resetFarm());

  test("Edit corrects a milking's litres, fat and SNF; totals follow", async ({ page }) => {
    const today = todayISO();
    const morning = readFarm().milk.find((m) => m.date === today && m.session === "Morning")!;
    await page.goto(`/milk?day=${today}`);
    const entries = page.getByRole("region", { name: `Entries on ${shortDate(today)}` });
    await entries.getByRole("button", { name: `Edit Morning milking · ${L(morning.litres)}` }).click();
    const form = entries.getByRole("form", { name: "Edit Morning milking" });
    await expect(form.getByLabel("SNF %")).toHaveValue("8.5");
    await form.getByLabel("Litres").fill("150");
    await form.getByLabel("Fat %").fill("4.2");
    await form.getByLabel("SNF %").fill("8.7");
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(entries.getByText(`Morning milking · ${L(150)}`)).toBeVisible();
    await expect(entries).toContainText("Fat 4.2% · SNF 8.7%");
    expect(readFarm().milk.find((m) => m.id === morning.id)).toMatchObject({ litres: 150, fat: 4.2, snf: 8.7 });
    const week = totals(addDays(today, -6), today);
    await expect(kpi(page, "Produced")).toHaveText(L(week.produced));
  });

  test("emptying fat and SNF in Edit removes them", async ({ page }) => {
    const today = todayISO();
    const evening = readFarm().milk.find((m) => m.date === today && m.session === "Evening")!;
    await page.goto(`/milk?day=${today}`);
    const entries = page.getByRole("region", { name: `Entries on ${shortDate(today)}` });
    await entries.getByRole("button", { name: `Edit Evening milking · ${L(evening.litres)}` }).click();
    const form = entries.getByRole("form", { name: "Edit Evening milking" });
    await form.getByLabel("Fat %").fill("");
    await form.getByLabel("SNF %").fill("");
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(form).toBeHidden();
    const saved = readFarm().milk.find((m) => m.id === evening.id)!;
    expect(saved.fat).toBeUndefined();
    expect(saved.snf).toBeUndefined();
    await expect(entries).not.toContainText("SNF 8.6%");
  });

  test("a milking can't be moved onto a session already recorded", async ({ page }) => {
    const today = todayISO();
    const db = readFarm();
    const morning = db.milk.find((m) => m.date === today && m.session === "Morning")!;
    test.skip(!db.milk.some((m) => m.date === today && m.session === "Evening"), "needs both sessions today");
    await page.goto(`/milk?day=${today}`);
    const entries = page.getByRole("region", { name: `Entries on ${shortDate(today)}` });
    await entries.getByRole("button", { name: `Edit Morning milking · ${L(morning.litres)}` }).click();
    const form = entries.getByRole("form", { name: "Edit Morning milking" });
    await form.getByLabel("Session").selectOption("Evening");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form.getByText("Evening milk for that day is already recorded. Change that entry instead.")).toBeVisible();
  });

  test("Edit corrects a supply's buyer, litres and rate", async ({ page }) => {
    const today = todayISO();
    const supply = readFarm().supply.find((s) => s.date === today)!;
    await page.goto(`/milk?day=${today}`);
    const entries = page.getByRole("region", { name: `Entries on ${shortDate(today)}` });
    await entries.getByRole("button", { name: `Edit Supply to ${supply.buyer} · ${L(supply.litres)}` }).click();
    const form = entries.getByRole("form", { name: `Edit supply to ${supply.buyer}` });
    await form.getByLabel("Buyer").fill("Village dairy");
    await form.getByLabel("Rate (₹ / L)").fill("50");
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(entries.getByText(`Supply to Village dairy · ${L(supply.litres)}`)).toBeVisible();
    expect(readFarm().supply.find((s) => s.id === supply.id)).toMatchObject({ buyer: "Village dairy", rate: 50 });
  });
});
