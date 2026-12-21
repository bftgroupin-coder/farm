import { expect, test, type Page } from "@playwright/test";
import { readFarm, resetFarm, thisMonth, todayISO, freshFarmForEachFile } from "./support/farm";
import { pdfLines } from "./support/pdf-text";

freshFarmForEachFile();

/*
 * The demo payroll (src/lib/seed.ts), this month:
 *   Suresh M.  ₹18,000  advance ₹5,000 on the 1st  → balance ₹13,000, Part paid
 *   Ravi K.    ₹16,000  salary ₹16,000 on the 1st  → balance ₹0, Paid
 *   Anita P.   ₹20,000  nothing yet                → balance ₹20,000, Not paid
 * Earlier months are all paid in full.
 */

const MONTH = thisMonth();
const DAYS_SO_FAR = Number(todayISO().slice(8, 10));

function prevMonthOf(ym: string) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

const payTable = (page: Page) => page.getByRole("region", { name: "This month's pay" });
const row = (page: Page, name: string) => payTable(page).getByRole("row").filter({ hasText: name });
const paymentForm = (page: Page) => page.getByRole("form", { name: "Record payment" });
const paymentMessage = (page: Page) => paymentForm(page).locator("p[aria-live=polite]");
const staffByName = (name: string) => readFarm().staff.find((s) => s.name === name)!;

async function recordPayment(page: Page, { type, staff, amount, note }: { type: "Advance" | "Salary" | "Bonus"; staff: string; amount?: string; note?: string }) {
  const form = paymentForm(page);
  await form.getByText(type, { exact: true }).click();
  await form.getByLabel("Staff").selectOption({ label: staff });
  if (amount !== undefined) await form.getByLabel("Amount (₹)").fill(amount);
  if (note) await form.getByLabel("Note (optional)").fill(note);
  await form.getByRole("button", { name: `Save ${type.toLowerCase()}` }).click();
}

test.beforeEach(() => resetFarm());
test.afterAll(() => resetFarm());

test.describe("This month's payroll", () => {
  test("shows the totals and each person's balance and status", async ({ page }) => {
    await page.goto("/salary");
    await expect(page).toHaveTitle("Staff salary · Farm Management");
    await expect(page.getByRole("heading", { level: 1, name: "Staff salary" })).toBeVisible();

    const main = page.getByRole("main");
    await expect(main).toContainText("Monthly payroll₹54,0003 staff");
    await expect(main).toContainText("Advances given₹5,000");
    await expect(main).toContainText("Salary paid₹16,0001 of 3 staff fully paid");
    await expect(main).toContainText("Balance to pay₹33,000");

    await expect(row(page, "Suresh M.")).toContainText(/₹18,000.*₹5,000.*₹13,000.*Part paid/);
    await expect(row(page, "Ravi K.")).toContainText(/₹16,000.*₹0.*Paid/);
    await expect(row(page, "Anita P.")).toContainText(/₹20,000.*₹20,000.*Not paid/);

    // Only people with something left to pay get a Pay button.
    await expect(row(page, "Anita P.").getByRole("button", { name: "Pay ₹20,000" })).toBeVisible();
    await expect(row(page, "Ravi K.").getByRole("button", { name: /^Pay/ })).toHaveCount(0);
  });

  test("days present default to every day so far", async ({ page }) => {
    await page.goto("/salary");
    await expect(page.getByRole("button", { name: `Days present for Ravi K.: ${DAYS_SO_FAR} of ${DAYS_SO_FAR}. Change` })).toContainText("(default)");
  });
});

test.describe("Staff members", () => {
  test("adds someone to the payroll", async ({ page }) => {
    await page.goto("/salary");
    await page.getByRole("link", { name: "Add staff" }).click();
    await expect(page).toHaveURL(/\/salary\?staff=new$/);

    const form = page.getByRole("form", { name: "Add staff" });
    await form.getByLabel("Name").fill("Kavya S.");
    await form.getByLabel("Job (optional)").fill("Goat care");
    await form.getByLabel("Monthly salary (₹)").fill("15000");
    await form.getByRole("button", { name: "Add to payroll" }).click();

    await expect(page).toHaveURL(/\/salary$/);
    await expect(row(page, "Kavya S.")).toContainText(/Goat care.*₹15,000.*Not paid/);
    await expect(page.getByRole("main")).toContainText("Monthly payroll₹69,0004 staff");
    expect(staffByName("Kavya S.")).toMatchObject({ job: "Goat care", salary: 15000, active: true });
    // New staff can be paid straight away.
    await expect(paymentForm(page).getByLabel("Staff").locator("option", { hasText: "Kavya S." })).toHaveCount(1);
  });

  test("Cancel closes the form without saving", async ({ page }) => {
    await page.goto("/salary?staff=new");
    await page.getByRole("form", { name: "Add staff" }).getByLabel("Name").fill("Not saved");
    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(page).toHaveURL(/\/salary$/);
    await expect(page.getByRole("form", { name: "Add staff" })).toHaveCount(0);
    expect(readFarm().staff.some((s) => s.name === "Not saved")).toBe(false);
  });

  test("edits a salary and the balance follows", async ({ page }) => {
    await page.goto("/salary");
    await page.getByRole("link", { name: "Edit Ravi K." }).click();
    const form = page.getByRole("form", { name: "Edit Ravi K." });
    await expect(form.getByLabel("Monthly salary (₹)")).toHaveValue("16000");
    await form.getByLabel("Monthly salary (₹)").fill("17000");
    await form.getByRole("button", { name: "Save details" }).click();

    await expect(page).toHaveURL(/\/salary$/);
    await expect(row(page, "Ravi K.")).toContainText(/₹17,000.*₹1,000.*Part paid/);
    expect(staffByName("Ravi K.").salary).toBe(17000);
  });

  test("someone who has left drops off this month but stays in months they were paid", async ({ page }) => {
    await page.goto(`/salary?staff=${staffByName("Anita P.").id}`);
    const form = page.getByRole("form", { name: "Edit Anita P." });
    await form.getByLabel(/Has left the farm/).check();
    await form.getByRole("button", { name: "Save details" }).click();

    await expect(page).toHaveURL(/\/salary$/);
    await expect(row(page, "Anita P.")).toHaveCount(0);
    await expect(paymentForm(page).getByLabel("Staff").locator("option", { hasText: "Anita P." })).toHaveCount(0);
    expect(staffByName("Anita P.").active).toBe(false);

    await page.goto(`/salary?month=${prevMonthOf(MONTH)}`);
    await expect(row(page, "Anita P.")).toContainText("(left)");
  });

  test("removes someone added by mistake, but not someone with payments", async ({ page }) => {
    // Anita has been paid in earlier months: removing her is refused.
    await page.goto(`/salary?staff=${staffByName("Anita P.").id}`);
    await page.getByTitle("Remove Anita P.", { exact: true }).click();
    const refuse = page.getByRole("form", { name: "Remove Anita P." });
    await refuse.getByRole("button", { name: "Yes, remove Anita P." }).click();
    await expect(refuse).toContainText("This person has payments recorded");
    expect(readFarm().staff.some((s) => s.name === "Anita P.")).toBe(true);

    // Someone new with no payments goes.
    await page.goto("/salary?staff=new");
    const add = page.getByRole("form", { name: "Add staff" });
    await add.getByLabel("Name").fill("Typo Name");
    await add.getByLabel("Monthly salary (₹)").fill("1000");
    await add.getByRole("button", { name: "Add to payroll" }).click();
    await expect(row(page, "Typo Name")).toHaveCount(1);

    await page.getByRole("link", { name: "Edit Typo Name" }).click();
    await page.getByTitle("Remove Typo Name", { exact: true }).click();
    await page.getByRole("form", { name: "Remove Typo Name" }).getByRole("button", { name: "Yes, remove Typo Name" }).click();
    await expect(page).toHaveURL(/\/salary$/);
    await expect(row(page, "Typo Name")).toHaveCount(0);
    expect(readFarm().staff.some((s) => s.name === "Typo Name")).toBe(false);
  });
});

test.describe("Days present", () => {
  test("the owner enters the days someone was present", async ({ page }) => {
    await page.goto("/salary");
    await page.getByRole("button", { name: /^Days present for Ravi K\./ }).click();
    const input = page.getByLabel(`Days present for Ravi K., out of ${DAYS_SO_FAR}`);
    await input.fill("12");
    await row(page, "Ravi K.").getByRole("button", { name: "Save" }).click();

    const cell = page.getByRole("button", { name: `Days present for Ravi K.: 12 of ${DAYS_SO_FAR}. Change` });
    await expect(cell).toBeVisible();
    await expect(cell).not.toContainText("(default)");
    expect(readFarm().staffDays).toContainEqual({ staffId: staffByName("Ravi K.").id, month: MONTH, days: 12 });
  });

  test("Escape closes the editor without saving", async ({ page }) => {
    await page.goto("/salary");
    await page.getByRole("button", { name: /^Days present for Suresh M\./ }).click();
    const input = page.getByLabel(`Days present for Suresh M., out of ${DAYS_SO_FAR}`);
    await input.fill("3");
    await input.press("Escape");
    await expect(input).toHaveCount(0);
    expect(readFarm().staffDays).toHaveLength(0);
  });
});

test.describe("Recording payments", () => {
  test("an advance comes off the balance and is saved as a Staff wages expense", async ({ page }) => {
    await page.goto("/salary");
    await recordPayment(page, { type: "Advance", staff: "Anita P.", amount: "3000", note: "School fees" });
    await expect(paymentMessage(page)).toHaveText("Advance of ₹3,000 saved for Anita P.");
    await expect(row(page, "Anita P.")).toContainText(/₹3,000.*₹17,000.*Part paid/);
    await expect(page.getByRole("region", { name: "Payment history" }).getByRole("row").filter({ hasText: "School fees" })).toContainText(/Anita P\..*Advance.*Cash.*₹3,000/);
    // The form clears for the next entry.
    await expect(paymentForm(page).getByLabel("Amount (₹)")).toHaveValue("");

    const data = readFarm();
    const payment = data.salaryPayments.find((p) => p.note === "School fees")!;
    expect(payment).toMatchObject({ staffId: staffByName("Anita P.").id, type: "Advance", mode: "Cash", amount: 3000, date: todayISO() });
    const expense = data.expenses.find((e) => e.id === payment.expenseId)!;
    expect(expense).toMatchObject({ category: "Staff wages", section: "farm", amount: 3000, description: "Advance — Anita P.", salaryPaymentId: payment.id });
  });

  test("a salary with no amount pays whatever is left", async ({ page }) => {
    await page.goto("/salary");
    await paymentForm(page).getByText("Salary", { exact: true }).click();
    await paymentForm(page).getByLabel("Staff").selectOption({ label: "Suresh M." });
    await expect(paymentForm(page).getByLabel("Amount (₹)")).toHaveAttribute("placeholder", "₹13,000 left");
    await recordPayment(page, { type: "Salary", staff: "Suresh M." });
    await expect(paymentMessage(page)).toHaveText("Salary of ₹13,000 saved for Suresh M.");
    await expect(row(page, "Suresh M.")).toContainText(/₹0.*Paid/);
  });

  test("a bonus is extra and does not change the balance", async ({ page }) => {
    await page.goto("/salary");
    await recordPayment(page, { type: "Bonus", staff: "Ravi K.", amount: "1000" });
    await expect(paymentMessage(page)).toHaveText("Bonus of ₹1,000 saved for Ravi K.");
    await expect(row(page, "Ravi K.")).toContainText("Paid");
    const ravi = staffByName("Ravi K.").id;
    const bonus = readFarm().salaryPayments.find((p) => p.staffId === ravi && p.type === "Bonus" && p.date === todayISO())!;
    expect(readFarm().expenses.find((e) => e.salaryPaymentId === bonus.id)).toMatchObject({ amount: 1000, description: "Bonus — Ravi K." });
  });

  test("cannot pay more than is left this month", async ({ page }) => {
    await page.goto("/salary");
    await recordPayment(page, { type: "Advance", staff: "Suresh M.", amount: "20000" });
    await expect(paymentMessage(page)).toHaveText("Suresh M. has ₹13,000 left to pay this month.");
    // What was typed stays, so it can be corrected.
    await expect(paymentForm(page).getByLabel("Amount (₹)")).toHaveValue("20000");
    expect(readFarm().salaryPayments.filter((p) => p.date === todayISO())).toHaveLength(0);
  });

  test("someone already paid in full cannot be paid salary again", async ({ page }) => {
    await page.goto("/salary");
    await recordPayment(page, { type: "Salary", staff: "Ravi K." });
    await expect(paymentMessage(page)).toHaveText("Ravi K. is already paid in full for this month.");
  });

  test("a payment date in the future is refused", async ({ page }) => {
    await page.goto("/salary");
    const date = paymentForm(page).getByLabel("Date");
    // The date box stops this in the browser; remove its limit to check the server does too.
    await date.evaluate((el) => el.removeAttribute("max"));
    await date.fill("2999-01-01");
    await recordPayment(page, { type: "Advance", staff: "Anita P.", amount: "100" });
    await expect(paymentMessage(page)).toHaveText("The payment date can't be in the future.");
  });

  test("the Pay button pays the whole balance", async ({ page }) => {
    await page.goto("/salary");
    await row(page, "Anita P.").getByRole("button", { name: "Pay ₹20,000" }).click();
    // Once paid, the row's Pay button (and its message) give way to a dash.
    await expect(row(page, "Anita P.")).toContainText(/₹0.*Paid/);
    await expect(row(page, "Anita P.").getByRole("button", { name: /^Pay/ })).toHaveCount(0);
    await expect(page.getByRole("main")).toContainText("Balance to pay₹13,000");
    const anita = staffByName("Anita P.").id;
    expect(readFarm().salaryPayments.find((p) => p.staffId === anita && p.date === todayISO())).toMatchObject({ type: "Salary", amount: 20000 });
  });

  test("Undo removes the payment and its expense", async ({ page }) => {
    const suresh = staffByName("Suresh M.").id;
    const advance = readFarm().salaryPayments.find((p) => p.staffId === suresh && p.date === `${MONTH}-01`)!;
    await page.goto("/salary");
    await page.getByRole("button", { name: /^Undo advance of ₹5,000 to Suresh M\./ }).click();

    await expect(row(page, "Suresh M.")).toContainText(/₹18,000.*₹18,000.*Not paid/);
    await expect(page.getByRole("button", { name: /^Undo advance of ₹5,000 to Suresh M\./ })).toHaveCount(0);
    const data = readFarm();
    expect(data.salaryPayments.some((p) => p.id === advance.id)).toBe(false);
    expect(data.expenses.some((e) => e.id === advance.expenseId || e.salaryPaymentId === advance.id)).toBe(false);
  });
});

test.describe("Other months and payslips", () => {
  test("last month shows everyone paid", async ({ page }) => {
    const prev = prevMonthOf(MONTH);
    await page.goto("/salary");
    await page.getByLabel("Month", { exact: true }).selectOption(prev);
    await expect(page).toHaveURL(new RegExp(`/salary\\?month=${prev}$`));
    await expect(page.getByRole("heading", { level: 2, name: monthLabel(prev) })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("Balance to pay₹0Everyone is paid");
    for (const name of ["Suresh M.", "Ravi K.", "Anita P."]) await expect(row(page, name)).toContainText("Paid");
  });

  test("Download payslips gives a PDF with one line per person", async ({ page }) => {
    await page.goto("/salary");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download payslips" }).click()]);
    expect(download.suggestedFilename()).toBe(`payslips-${MONTH}.pdf`);

    const res = await page.request.get(`/salary/report?month=${MONTH}`);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    const lines = await pdfLines(await res.body());
    expect(lines).toContain("Payslips");
    expect(lines).toContain(`${monthLabel(MONTH)} · ${DAYS_SO_FAR} days so far`);
    expect(lines).toContain("Name | Job | Days present | Salary | Advance | Salary paid | Bonus | Total paid | Balance | Status");
    expect(lines).toContain(`Anita P. | Animal care & medicine | ${DAYS_SO_FAR} | ₹20,000 | ₹0 | ₹0 | ₹0 | ₹0 | ₹20,000 | Not paid`);
    expect(lines).toContain(`Ravi K. | Feeding & cleaning | ${DAYS_SO_FAR} | ₹16,000 | ₹0 | ₹16,000 | ₹0 | ₹16,000 | ₹0 | Paid`);
    expect(lines).toContain(`Suresh M. | Milking & milk supply | ${DAYS_SO_FAR} | ₹18,000 | ₹5,000 | ₹0 | ₹0 | ₹5,000 | ₹13,000 | Part paid`);
    expect(lines).toContain("Total | ₹54,000 | ₹5,000 | ₹16,000 | ₹0 | ₹21,000 | ₹33,000");
  });
});

test.describe("Editing payments", () => {
  test.beforeEach(() => resetFarm());

  test("Edit corrects a payment and its Staff wages expense", async ({ page }) => {
    const suresh = staffByName("Suresh M.").id;
    const advance = readFarm().salaryPayments.find((p) => p.staffId === suresh && p.date === `${MONTH}-01`)!;
    await page.goto("/salary");
    await page.getByRole("button", { name: /^Edit advance of ₹5,000 to Suresh M\./ }).click();
    const form = page.getByRole("form", { name: "Edit payment to Suresh M." });
    await expect(form.getByLabel("Amount (₹)")).toHaveValue("5000");
    await form.getByLabel("Amount (₹)").fill("6000");
    await form.getByLabel("Paid by").selectOption("UPI");
    await form.getByLabel("Note (optional)").fill("Medical");
    await form.getByRole("button", { name: "Save changes" }).click();

    await expect(form).toHaveCount(0);
    await expect(row(page, "Suresh M.")).toContainText(/₹18,000.*₹6,000.*₹12,000.*Part paid/);
    const data = readFarm();
    expect(data.salaryPayments.find((p) => p.id === advance.id)).toMatchObject({ amount: 6000, mode: "UPI", note: "Medical" });
    expect(data.expenses.find((e) => e.salaryPaymentId === advance.id)).toMatchObject({ amount: 6000, category: "Staff wages" });
  });

  test("an edit can't pay more than is owed that month", async ({ page }) => {
    await page.goto("/salary");
    await page.getByRole("button", { name: /^Edit advance of ₹5,000 to Suresh M\./ }).click();
    const form = page.getByRole("form", { name: "Edit payment to Suresh M." });
    await form.getByLabel("Amount (₹)").fill("19000");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form.locator("p[aria-live=polite]")).toHaveText("Suresh M. has ₹18,000 left to pay for that month.");
  });
});
