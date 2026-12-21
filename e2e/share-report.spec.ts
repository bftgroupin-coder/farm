import { expect, test, type Page } from "@playwright/test";

/** Replaces the device share sheet with a stub that records what was shared. */
async function fakeShareSheet(page: Page, canShareFiles = true) {
  await page.addInitScript((canShare) => {
    const w = window as unknown as { shared: { title?: string; name: string; size: number }[] };
    w.shared = [];
    Object.defineProperty(navigator, "canShare", { configurable: true, value: canShare ? () => true : undefined });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: ShareData) => {
        for (const f of data.files ?? []) w.shared.push({ title: data.title, name: f.name, size: f.size });
      },
    });
  }, canShareFiles);
}

const shared = (page: Page) => page.evaluate(() => (window as unknown as { shared: { title?: string; name: string; size: number }[] }).shared);

function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const SCREENS = [
  { path: "/expenses", file: () => `expenses-${thisMonth()}.pdf`, title: /^Expenses – / },
  { path: "/profit", file: () => `profit-loss-${thisMonth()}.pdf`, title: /^Profit & Loss – / },
  { path: "/salary", file: () => `payslips-${thisMonth()}.pdf`, title: /^Payslips – / },
  { path: "/milk?period=week", file: () => /^milk-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.pdf$/, title: "Milk records – last 7 days" },
];

test.describe("Share report", () => {
  for (const s of SCREENS) {
    test(`${s.path}: Share sends the report file to the share sheet`, async ({ page }) => {
      await fakeShareSheet(page);
      await page.goto(s.path);
      await page.getByRole("button", { name: "Share" }).click();
      await expect.poll(() => shared(page)).toHaveLength(1);
      const [item] = await shared(page);
      const want = s.file();
      if (typeof want === "string") expect(item!.name).toBe(want);
      else expect(item!.name).toMatch(want);
      if (typeof s.title === "string") expect(item!.title).toBe(s.title);
      else expect(item!.title).toMatch(s.title);
      expect(item!.size).toBeGreaterThan(0);
    });
  }

  test("where the browser can't share files, the report downloads instead and says so", async ({ page }) => {
    await fakeShareSheet(page, false);
    await page.goto("/expenses");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Share" }).click()]);
    expect(download.suggestedFilename()).toBe(`expenses-${thisMonth()}.pdf`);
    await expect(page.getByRole("status").filter({ hasText: "can't share files" })).toBeVisible();
    expect(await shared(page)).toEqual([]);
  });
});
