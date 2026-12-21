import { expect, test, type Page } from "@playwright/test";
import type { GoatVaccination } from "../src/lib/types";
import { addDays, readFarm, resetFarm, todayISO, updateFarm, freshFarmForEachFile } from "./support/farm";

/*
 * Goat vaccination (/goats/vaccination). The demo farm has no doses yet, one
 * batch on the farm (Batch 2: G001–G005, bought 75 days ago) and Batch 1 fully sold.
 */

freshFarmForEachFile();
test.beforeEach(() => resetFarm());

const URL = "/goats/vaccination";
/** The Record vaccination page (record a dose given, or plan one). */
const NEW = "/goats/vaccination/new";
const batch2 = () => readFarm().goatBatches.find((b) => b.name === "Batch 2")!;
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

const form = (page: Page) => page.getByRole("form", { name: "Record vaccination" });
const message = (page: Page, name = "Record vaccination") => page.getByRole("form", { name }).locator("p[aria-live=polite]").last();
/** The note at the top of the schedule after saving. */
const saved = (page: Page) => page.locator("main p[role=status]").filter({ visible: true });
const kpi = (page: Page, label: string) => page.getByRole("region", { name: "Vaccination summary" }).locator(".card", { has: page.getByText(label, { exact: true }) });
const schedule = (page: Page) => page.getByRole("region", { name: "Vaccination schedule" });
const scheduleRows = (page: Page) => schedule(page).locator("tbody tr");

/** Put doses straight into the farm file. */
function plant(...doses: Partial<GoatVaccination>[]) {
  updateFarm((db) => {
    const b = db.goatBatches.find((x) => x.name === "Batch 2")!;
    for (const [i, d] of doses.entries()) {
      db.goatVaccinations.push({ id: `dose-${i}`, batchId: b.id, vaccine: "PPR", createdBy: "x", createdAt: new Date().toISOString(), ...d } as GoatVaccination);
    }
  });
}

function givenToAll(date: string, extra: Partial<NonNullable<GoatVaccination["given"]>> = {}) {
  const ids = readFarm().goats.filter((g) => g.batchId === batch2().id).map((g) => g.id);
  return { date, goatIds: ids, batchSize: ids.length, recordedBy: "x", ...extra };
}

test.describe("Empty schedule", () => {
  test("shows the demo farm's goats and an empty schedule", async ({ page }) => {
    await page.goto(URL);
    await expect(page).toHaveTitle(/Goat Vaccination/);
    await expect(page.getByRole("heading", { level: 1, name: "Goat vaccination" })).toBeVisible();
    await expect(page.getByText("1 batch · 5 goats on farm")).toBeVisible();

    await expect(kpi(page, "Overdue")).toContainText("Nothing overdue");
    await expect(kpi(page, "Due this week")).toContainText("Nothing due");
    await expect(kpi(page, "Done this month")).toContainText("0 goats vaccinated");
    await expect(kpi(page, "Next due")).toContainText("Nothing planned");
    await expect(schedule(page)).toContainText("No vaccinations yet. Use Record vaccination to record one given, or plan the next one.");
    await expect(page.getByRole("form", { name: "Record vaccination" })).toHaveCount(0);

    // Record vaccination opens its own page.
    await page.getByRole("link", { name: "Record vaccination" }).click();
    await expect(page).toHaveURL(/\/goats\/vaccination\/new$/);
    await expect(page.getByRole("heading", { level: 1, name: "Record vaccination" })).toBeVisible();

    // Only batches with goats on the farm can be picked.
    const options = await form(page).getByLabel("Batch").locator("option").allTextContents();
    expect(options).toEqual(["Batch 2 · 5 goats"]);
    await expect(form(page).getByText("5 of 5 ticked")).toBeVisible();
    await expect(form(page).getByLabel("Date given")).toHaveValue(todayISO());
  });

  test("links back to the goat batches", async ({ page }) => {
    await page.goto(URL);
    await page.getByRole("link", { name: "View goat batches" }).click();
    await expect(page).toHaveURL(/\/goats$/);
  });

  test("with no goats on the farm the form says to add a batch first", async ({ page }) => {
    updateFarm((db) => {
      db.goats = [];
      db.goatBatches = [];
    });
    await page.goto(URL);
    await expect(page.getByText("0 batches · 0 goats on farm")).toBeVisible();
    await page.goto(NEW);
    await expect(page.getByText("There are no goats on the farm.")).toBeVisible();
    await page.getByRole("link", { name: "Add a batch" }).click();
    await expect(page).toHaveURL(/\/goats$/);
  });
});

test.describe("Recording a dose given", () => {
  test("saves the ticked goats, adds the cost to Expenses and plans the next dose", async ({ page }) => {
    const next = addDays(todayISO(), 30);
    await page.goto(NEW);
    const f = form(page);
    await f.getByLabel("Vaccine").fill("PPR");
    await f.getByRole("checkbox", { name: "G003" }).uncheck();
    await expect(f.getByText("4 of 5 ticked")).toBeVisible();
    await f.getByLabel("Given by").fill("Dr. Rao");
    await f.getByLabel("Cost (₹)").fill("750");
    await f.getByLabel("Next dose due (optional)").fill(next);
    await f.getByRole("button", { name: "Save vaccination" }).click();

    // Back on the schedule, which says what was saved.
    await expect(page).toHaveURL(/\/goats\/vaccination\?saved=/);
    await expect(saved(page)).toHaveText(`PPR saved for 4 of 5 goats in Batch 2. Cost added to Expenses. Next dose planned for ${shortDate(next)}.`);

    await expect(scheduleRows(page)).toHaveCount(2);
    // The planned next dose comes first, then the dose given.
    await expect(scheduleRows(page).nth(0)).toContainText("Upcoming");
    await expect(scheduleRows(page).nth(0)).toContainText(`Due ${shortDate(next)}`);
    await expect(scheduleRows(page).nth(0)).toContainText("5 goats");
    await expect(scheduleRows(page).nth(1)).toContainText("Done");
    await expect(scheduleRows(page).nth(1)).toContainText("4 of 5");
    await expect(scheduleRows(page).nth(1)).toContainText("Dr. Rao · ₹750");
    // The Vaccinated and Not vaccinated columns name who got the dose and who was left out.
    const batchTags = readFarm().goats.filter((g) => g.batchId === batch2().id && !g.sale).map((g) => g.tag);
    const others = batchTags.filter((t) => t !== "G003");
    // Two tags show; past two, the "+N more" dropdown holds the whole list.
    const tags = (row: number, list: string) =>
      scheduleRows(page).nth(row).getByRole("list", { name: list, exact: true, includeHidden: true }).getByRole("listitem", { includeHidden: true });
    await expect(tags(1, "Vaccinated")).toHaveText(others.slice(0, 2));
    await expect(tags(1, "Vaccinated, all")).toHaveText(others);
    await expect(tags(1, "Not vaccinated")).toHaveText(["G003"]);
    await expect(tags(0, "To vaccinate")).toHaveText(batchTags.slice(0, 2));
    await expect(tags(0, "To vaccinate, all")).toHaveText(batchTags);
    await scheduleRows(page).nth(0).getByText(`+${batchTags.length - 2} more`).click();
    await expect(tags(0, "To vaccinate, all").first()).toBeVisible();
    await expect(scheduleRows(page).nth(1)).toContainText(`Given ${shortDate(todayISO())}`);
    await expect(kpi(page, "Done this month")).toContainText("4 goats vaccinated");
    await expect(kpi(page, "Next due")).toContainText(shortDate(next));
    await expect(kpi(page, "Next due")).toContainText("Batch 2 · PPR");

    const db = readFarm();
    const g003 = db.goats.find((g) => g.tag === "G003")!.id;
    const given = db.goatVaccinations.find((v) => v.given)!;
    expect(given).toMatchObject({ batchId: batch2().id, vaccine: "PPR" });
    expect(given.given).toMatchObject({ date: todayISO(), batchSize: 5, by: "Dr. Rao", cost: 750 });
    expect(given.given!.goatIds).toHaveLength(4);
    expect(given.given!.goatIds).not.toContain(g003);
    expect(db.goatVaccinations.find((v) => !v.given)).toMatchObject({ vaccine: "PPR", due: next, batchId: batch2().id });
    const expense = db.expenses.find((e) => e.goatVaccinationId === given.id)!;
    expect(expense).toMatchObject({
      id: given.given!.expenseId,
      date: todayISO(),
      category: "Veterinary & medicine",
      section: "goats",
      description: "PPR — Batch 2, 4 goats",
      amount: 750,
    });
  });

  test("a dose with no cost or next date adds nothing else", async ({ page }) => {
    await page.goto(NEW);
    const before = readFarm().expenses.length;
    await form(page).getByLabel("Vaccine").fill("Deworming");
    await form(page).getByRole("button", { name: "Save vaccination" }).click();
    await expect(saved(page)).toHaveText("Deworming saved for 5 of 5 goats in Batch 2.");
    const db = readFarm();
    expect(db.goatVaccinations).toHaveLength(1);
    expect(db.goatVaccinations[0]!.given).not.toHaveProperty("cost");
    expect(db.expenses).toHaveLength(before);
  });

  test("Untick all disables saving; Tick all brings everyone back", async ({ page }) => {
    await page.goto(NEW);
    const f = form(page);
    await f.getByRole("button", { name: "Untick all" }).click();
    await expect(f.getByText("0 of 5 ticked")).toBeVisible();
    await expect(f.getByRole("button", { name: "Save vaccination" })).toBeDisabled();
    await f.getByRole("button", { name: "Tick all" }).click();
    await expect(f.getByText("5 of 5 ticked")).toBeVisible();
    await expect(f.getByRole("button", { name: "Save vaccination" })).toBeEnabled();
  });

  test("the goats listed follow the date given (bought after, or sold before, are left out)", async ({ page }) => {
    updateFarm((db) => {
      db.goats.find((g) => g.tag === "G005")!.sale = { date: addDays(todayISO(), -5), weight: 30, amount: 6000, recordedBy: "x" };
    });
    await page.goto(NEW);
    const f = form(page);
    await expect(f.getByLabel("Batch").locator("option")).toHaveText(["Batch 2 · 4 goats"]);
    await expect(f.getByText("4 of 4 ticked")).toBeVisible();
    await expect(f.getByRole("checkbox", { name: "G005" })).toHaveCount(0);

    // Six days ago G005 was still on the farm.
    await f.getByLabel("Date given").fill(addDays(todayISO(), -6));
    await expect(f.getByText("5 of 5 ticked")).toBeVisible();
    await expect(f.getByRole("checkbox", { name: "G005" })).toBeChecked();

    // Before the batch was bought there were no goats.
    await f.getByLabel("Date given").fill(addDays(todayISO(), -100));
    await expect(f.getByText("No goats were in this batch on that date.")).toBeVisible();
    await expect(f.getByText("0 of 0 ticked")).toBeVisible();
    await expect(f.getByRole("button", { name: "Save vaccination" })).toBeDisabled();
  });

  test("suggests the farm's vaccines and staff", async ({ page }) => {
    await page.goto(NEW);
    const vaccines = await page.locator("#v-vaccines option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    expect(vaccines).toEqual(expect.arrayContaining(["PPR", "Enterotoxaemia (ET)", "Goat pox", "FMD", "Deworming"]));
    const givers = await page.locator("#v-givers option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    expect(givers).toEqual(expect.arrayContaining(["Suresh M.", "Ravi K.", "Anita P."]));
  });
});

test.describe("Recording a dose given: mistakes are caught", () => {
  test("the next dose must come after the date given", async ({ page }) => {
    await page.goto(NEW);
    const f = form(page);
    await f.getByLabel("Vaccine").fill("PPR");
    await f.getByLabel("Next dose due (optional)").evaluate((el: HTMLInputElement) => el.removeAttribute("min"));
    await f.getByLabel("Next dose due (optional)").fill(todayISO());
    await f.getByRole("button", { name: "Save vaccination" }).click();
    await expect(message(page)).toHaveText("The next dose must be due after the date given.");
    expect(readFarm().goatVaccinations).toHaveLength(0);
  });

  test("the date given can't be in the future", async ({ page }) => {
    await page.goto(NEW);
    const f = form(page);
    await expect(f.getByLabel("Date given")).toHaveAttribute("max", todayISO());
    await f.getByLabel("Vaccine").fill("PPR");
    await f.getByLabel("Date given").evaluate((el: HTMLInputElement) => el.removeAttribute("max"));
    await f.getByLabel("Date given").fill(addDays(todayISO(), 3));
    await f.getByRole("button", { name: "Save vaccination" }).click();
    await expect(message(page)).toHaveText("The date given can't be in the future. To plan a dose, choose “Plan”.");
  });

  test("a cost of zero or less is refused", async ({ page }) => {
    await page.goto(NEW);
    const f = form(page);
    await f.getByLabel("Vaccine").fill("PPR");
    await f.getByLabel("Cost (₹)").evaluate((el: HTMLInputElement) => el.removeAttribute("min"));
    await f.getByLabel("Cost (₹)").fill("0");
    await f.getByRole("button", { name: "Save vaccination" }).click();
    await expect(message(page)).toHaveText("Cost must be a number between 1 and 10000000.");
  });

  test("the vaccine name is required", async ({ page }) => {
    await page.goto(NEW);
    const f = form(page);
    await f.getByLabel("Vaccine").evaluate((el: HTMLInputElement) => el.removeAttribute("required"));
    await f.getByRole("button", { name: "Save vaccination" }).click();
    await expect(message(page)).toHaveText("Please fill in vaccine.");
  });
});

test.describe("Planning doses", () => {
  async function plan(page: Page, vaccine: string, due: string) {
    await page.goto(NEW);
    const f = form(page);
    await f.locator("label", { hasText: /^Plan$/ }).click();
    await expect(f.getByLabel("Date given")).toHaveCount(0);
    await f.getByLabel("Vaccine").fill(vaccine);
    await f.getByLabel("Due on").fill(due);
    await f.getByRole("button", { name: "Plan dose" }).click();
  }

  test("a dose within 7 days is due this week, a later one is upcoming", async ({ page }) => {
    const soon = addDays(todayISO(), 3);
    const later = addDays(todayISO(), 20);
    await page.goto(NEW);
    await expect(form(page).getByLabel("Due on")).toHaveCount(0);

    await plan(page, "Goat pox", soon);
    await expect(saved(page)).toHaveText(`Goat pox planned for Batch 2 on ${shortDate(soon)}.`);
    await plan(page, "FMD", later);
    await expect(saved(page)).toHaveText(`FMD planned for Batch 2 on ${shortDate(later)}.`);

    await expect(scheduleRows(page)).toHaveCount(2);
    await expect(scheduleRows(page).nth(0)).toContainText("Goat pox");
    await expect(scheduleRows(page).nth(0)).toContainText("Due this week");
    await expect(scheduleRows(page).nth(1)).toContainText("FMD");
    await expect(scheduleRows(page).nth(1)).toContainText("Upcoming");
    await expect(kpi(page, "Due this week")).toContainText("1");
    await expect(kpi(page, "Due this week")).toContainText("5 goats to vaccinate");
    await expect(kpi(page, "Next due")).toContainText(shortDate(soon));
    await expect(kpi(page, "Next due")).toContainText("Batch 2 · Goat pox");

    const db = readFarm();
    expect(db.goatVaccinations.map((v) => [v.vaccine, v.due, v.given])).toEqual([
      ["Goat pox", soon, undefined],
      ["FMD", later, undefined],
    ]);
  });

  test("a planned dose can't be due in the past", async ({ page }) => {
    await page.goto(NEW);
    const f = form(page);
    await f.locator("label", { hasText: /^Plan$/ }).click();
    await f.getByLabel("Vaccine").fill("PPR");
    await f.getByLabel("Due on").evaluate((el: HTMLInputElement) => el.removeAttribute("min"));
    await f.getByLabel("Due on").fill(addDays(todayISO(), -1));
    await f.getByRole("button", { name: "Plan dose" }).click();
    await expect(message(page)).toHaveText("A planned dose must be due today or later. To record one already given, choose “Given”.");
  });

  test("a planned dose that has passed shows as overdue, first in the list", async ({ page }) => {
    plant(
      { vaccine: "Goat pox", due: addDays(todayISO(), 20) },
      { vaccine: "FMD", due: addDays(todayISO(), -5) },
    );
    await page.goto(URL);
    await expect(kpi(page, "Overdue")).toContainText("1");
    await expect(kpi(page, "Overdue")).toContainText("Batch 2 · FMD");
    await expect(scheduleRows(page).nth(0)).toContainText("FMD");
    await expect(scheduleRows(page).nth(0)).toContainText("Overdue");
  });
});

test.describe("Marking a planned dose done", () => {
  test("Mark done opens a page that fixes the batch and vaccine and records who got it", async ({ page }) => {
    const due = addDays(todayISO(), 2);
    plant({ id: "planned-fmd", vaccine: "FMD", due });
    await page.goto(URL);
    await page.getByRole("link", { name: "Mark FMD for Batch 2 as done" }).click();
    await expect(page).toHaveURL(/\/goats\/vaccination\/planned-fmd\/done$/);

    const f = page.getByRole("form", { name: "Mark dose done" });
    await expect(f.getByRole("heading", { level: 1, name: "Mark dose done" })).toBeVisible();
    await expect(f).toContainText("FMD for Batch 2");
    await expect(f.getByLabel("Vaccine")).toHaveCount(0);
    await expect(f.getByLabel("Batch")).toHaveCount(0);

    await f.getByRole("checkbox", { name: "G001" }).uncheck();
    await f.getByLabel("Cost (₹)").fill("300");
    await f.getByRole("button", { name: "Mark done" }).click();

    await expect(page).toHaveURL(/\/goats\/vaccination\?saved=/);
    await expect(saved(page)).toHaveText("FMD saved for 4 of 5 goats in Batch 2. Cost added to Expenses.");
    await expect(scheduleRows(page)).toHaveCount(1);
    await expect(scheduleRows(page).first()).toContainText("Done");
    await expect(scheduleRows(page).first()).toContainText("4 of 5");
    await expect(page.getByRole("link", { name: /^Mark .* as done$/ })).toHaveCount(0);

    const v = readFarm().goatVaccinations.find((x) => x.id === "planned-fmd")!;
    expect(v.due).toBe(due);
    expect(v.given).toMatchObject({ date: todayISO(), batchSize: 5, cost: 300 });
    expect(v.given!.goatIds).toHaveLength(4);
    expect(readFarm().expenses.find((e) => e.goatVaccinationId === "planned-fmd")).toMatchObject({ amount: 300, description: "FMD — Batch 2, 4 goats" });
  });

  test("Cancel leaves the planned dose as it was", async ({ page }) => {
    plant({ id: "planned-ppr", vaccine: "PPR", due: addDays(todayISO(), 4) });
    await page.goto(`${URL}/planned-ppr/done`);
    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(page).toHaveURL(/\/goats\/vaccination$/);
    await expect(schedule(page)).toBeVisible();
    expect(readFarm().goatVaccinations[0]!.given).toBeUndefined();
  });

  test("clicking a planned dose's row opens its Mark done page", async ({ page }) => {
    plant({ id: "planned-ppr", vaccine: "PPR", due: addDays(todayISO(), 4) });
    await page.goto(URL);
    await scheduleRows(page).first().getByRole("cell", { name: "PPR", exact: true }).click();
    await expect(page).toHaveURL(/\/goats\/vaccination\/planned-ppr\/done$/);
  });

  test("old ?do= links open the Mark done page", async ({ page }) => {
    plant({ id: "planned-ppr", vaccine: "PPR", due: addDays(todayISO(), 4) });
    await page.goto(`${URL}?do=planned-ppr`);
    await expect(page).toHaveURL(/\/goats\/vaccination\/planned-ppr\/done$/);
  });

  test("a dose already given has no Mark done page", async ({ page }) => {
    plant({ id: "given-ppr", vaccine: "PPR", given: givenToAll(todayISO()) });
    await page.goto(`${URL}/given-ppr/done`);
    // The page streams, so the status is already sent: check what it shows.
    await expect(page.getByText("This page could not be found.")).toBeVisible();
  });
});

test.describe("Filters and deleting", () => {
  test.beforeEach(() => {
    plant(
      { id: "d-over", vaccine: "FMD", due: addDays(todayISO(), -3) },
      { id: "d-due", vaccine: "Goat pox", due: addDays(todayISO(), 5) },
      { id: "d-up", vaccine: "Deworming", due: addDays(todayISO(), 40) },
      { id: "d-done", vaccine: "PPR", given: givenToAll(todayISO(), { cost: 600, expenseId: "e-done" }) },
    );
    updateFarm((db) => {
      db.expenses.push({ id: "e-done", date: todayISO(), category: "Veterinary & medicine", section: "goats", description: "PPR — Batch 2, 5 goats", amount: 600, addedBy: "x", goatVaccinationId: "d-done" });
    });
  });

  test("each status filter shows only its doses, with counts", async ({ page }) => {
    await page.goto(URL);
    const nav = page.getByRole("navigation", { name: "Filter by status" });
    await expect(nav.getByRole("link")).toHaveText(["All · 4", "Overdue · 1", "This week · 1", "Upcoming · 1", "Done · 1"]);
    await expect(nav.getByRole("link", { name: "All · 4" })).toHaveAttribute("aria-current", "page");
    // Overdue, due, upcoming, then done.
    await expect(scheduleRows(page).locator("td:nth-child(2) > span > span:first-child")).toHaveText(["FMD", "Goat pox", "Deworming", "PPR"]);

    for (const [link, vaccine, pill, filter] of [
      ["Overdue · 1", "FMD", "Overdue", "overdue"],
      ["This week · 1", "Goat pox", "Due this week", "due"],
      ["Upcoming · 1", "Deworming", "Upcoming", "upcoming"],
      ["Done · 1", "PPR", "Done", "done"],
    ] as const) {
      await nav.getByRole("link", { name: link }).click();
      await expect(page).toHaveURL(new RegExp(`filter=${filter}`));
      await expect(nav.getByRole("link", { name: link })).toHaveAttribute("aria-current", "page");
      await expect(scheduleRows(page)).toHaveCount(1);
      await expect(scheduleRows(page).first()).toContainText(vaccine);
      await expect(scheduleRows(page).first()).toContainText(pill);
    }
  });

  test("a filter with nothing in it says so", async ({ page }) => {
    updateFarm((db) => {
      db.goatVaccinations = db.goatVaccinations.filter((v) => v.id !== "d-over");
    });
    await page.goto(`${URL}?filter=overdue`);
    await expect(schedule(page)).toContainText("Nothing in this list.");
  });

  test("deleting a dose given also removes its cost from Expenses", async ({ page }) => {
    await page.goto(`${URL}?filter=done`);
    const row = scheduleRows(page).first();
    await row.locator('summary[title^="Delete"]').click();
    await expect(row.getByText("Delete PPR for Batch 2? Its cost also comes off Expenses.")).toBeVisible();
    await row.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(schedule(page)).toContainText("Nothing in this list.");
    const db = readFarm();
    expect(db.goatVaccinations.map((v) => v.id).sort()).toEqual(["d-due", "d-over", "d-up"]);
    expect(db.expenses.some((e) => e.id === "e-done")).toBe(false);
  });

  test("Edit changes a dose given: its goats, giver and cost, and the linked expense follows", async ({ page }) => {
    await page.goto(`${URL}?filter=done`);
    await scheduleRows(page).first().getByRole("link", { name: "Edit PPR for Batch 2" }).click();
    await expect(page).toHaveURL(/\/goats\/vaccination\/d-done\/edit$/);
    const f = page.getByRole("form", { name: "Edit vaccination" });
    await expect(f.getByLabel("Vaccine")).toHaveValue("PPR");
    await expect(f.getByLabel("Cost (₹)")).toHaveValue("600");
    await expect(f.getByText("5 of 5 ticked")).toBeVisible();
    await f.getByRole("checkbox", { name: "G003" }).uncheck();
    await f.getByLabel("Given by").fill("Dr. Rao");
    await f.getByLabel("Cost (₹)").fill("750");
    await f.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL(/\/goats\/vaccination\?saved=/);
    await expect(saved(page)).toContainText("PPR updated: 4 of 5 goats in Batch 2. Expenses updated.");
    const db = readFarm();
    const dose = db.goatVaccinations.find((v) => v.id === "d-done")!;
    expect(dose.given!.goatIds).toHaveLength(4);
    expect(dose.given!.by).toBe("Dr. Rao");
    expect(dose.given!.cost).toBe(750);
    const exp = db.expenses.filter((e) => e.goatVaccinationId === "d-done");
    expect(exp).toHaveLength(1);
    expect(exp[0]).toMatchObject({ id: "e-done", amount: 750, description: "PPR — Batch 2, 4 goats" });
  });

  test("View opens a dose's own page with every goat, and it can be deleted there", async ({ page }) => {
    await page.goto(`${URL}?filter=done`);
    await scheduleRows(page).first().getByRole("link", { name: "View PPR for Batch 2" }).click();
    await expect(page).toHaveURL(/\/goats\/vaccination\/d-done$/);
    await expect(page.getByRole("heading", { level: 1, name: "PPR" })).toBeVisible();
    const tags = readFarm().goats.filter((g) => g.batchId === batch2().id).map((g) => g.tag);
    await expect(page.getByRole("list", { name: "Vaccinated", exact: true }).getByRole("listitem")).toHaveText(tags);
    await expect(page.getByRole("region", { name: "Details" })).toContainText("₹600");

    await page.locator('summary[title^="Delete"]').click();
    await page.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(page).toHaveURL(/\/goats\/vaccination\?saved=/);
    await expect(saved(page)).toContainText("Vaccination deleted.");
    expect(readFarm().goatVaccinations.some((v) => v.id === "d-done")).toBe(false);
  });

  test("clearing the cost on Edit takes it off Expenses", async ({ page }) => {
    await page.goto(`${URL}/d-done/edit`);
    const f = page.getByRole("form", { name: "Edit vaccination" });
    await f.getByLabel("Cost (₹)").fill("");
    await f.getByRole("button", { name: "Save changes" }).click();
    await expect(saved(page)).toContainText("Its cost came off Expenses.");
    const db = readFarm();
    expect(db.goatVaccinations.find((v) => v.id === "d-done")!.given!.cost).toBeUndefined();
    expect(db.expenses.some((e) => e.goatVaccinationId === "d-done")).toBe(false);
  });

  test("Edit changes a planned dose's vaccine and due date", async ({ page }) => {
    await page.goto(`${URL}?filter=upcoming`);
    await scheduleRows(page).first().getByRole("link", { name: "Edit Deworming for Batch 2" }).click();
    const f = page.getByRole("form", { name: "Edit planned dose" });
    const due = addDays(todayISO(), 50);
    await f.getByLabel("Vaccine").fill("Enterotoxemia");
    await f.getByLabel("Due on").fill(due);
    await f.getByRole("button", { name: "Save changes" }).click();
    await expect(saved(page)).toContainText(`Enterotoxemia for Batch 2 updated: due ${shortDate(due)}.`);
    expect(readFarm().goatVaccinations.find((v) => v.id === "d-up")).toMatchObject({ vaccine: "Enterotoxemia", due });
  });

  test("deleting a planned dose", async ({ page }) => {
    await page.goto(`${URL}?filter=upcoming`);
    const row = scheduleRows(page).first();
    await row.locator('summary[title^="Delete"]').click();
    await expect(row.getByText("Delete Deworming for Batch 2?")).toBeVisible();
    await row.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(schedule(page)).toContainText("Nothing in this list.");
    expect(readFarm().goatVaccinations.some((v) => v.id === "d-up")).toBe(false);
  });

  test("a dose whose batch is gone shows as Deleted batch and can't be marked done", async ({ page }) => {
    updateFarm((db) => {
      db.goatVaccinations.push({ id: "orphan", batchId: "no-such-batch", vaccine: "Goat pox", due: addDays(todayISO(), 1), createdBy: "x", createdAt: new Date().toISOString() });
    });
    await page.goto(`${URL}?filter=due`);
    const row = scheduleRows(page).filter({ hasText: "Deleted batch" });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("link", { name: /Mark done/ })).toHaveCount(0);
  });
});
