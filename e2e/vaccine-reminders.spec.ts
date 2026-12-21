import { expect, test, type Page } from "@playwright/test";
import { addDays, readFarm, resetFarm, todayISO, updateFarm, freshFarmForEachFile } from "./support/farm";

/*
 * Vaccination notifications. A dated dose still to give (a goat dose planned
 * on the schedule, a cow's "next due") alerts on its day: a red bar on every
 * owner page and a count on the bell. The bell lists every one, coming up too.
 */

freshFarmForEachFile();
test.beforeEach(() => {
  resetFarm();
  // Start with nothing due: no planned goat doses, no cow "next due" dates.
  updateFarm((db) => {
    db.goatVaccinations = [];
    for (const v of db.vaccinations) delete v.nextDue;
  });
});

const bar = (page: Page) => page.getByRole("region", { name: "Vaccination reminders" });
// The menu can hold more than one bell (top bar and menu row); use the one on screen.
const bell = (page: Page) =>
  page.getByRole("button", { name: /^Notifications/ }).filter({ visible: true }).first();
const panel = (page: Page) => page.getByRole("region", { name: "Notifications" });

function planGoatDose(id: string, vaccine: string, due: string) {
  updateFarm((db) => {
    const batch = db.goatBatches.find((b) => b.name === "Batch 2")!;
    db.goatVaccinations.push({ id, batchId: batch.id, vaccine, due, createdBy: "x", createdAt: new Date().toISOString() });
  });
}

function cowNextDue(tag: string, vaccine: string, nextDue: string) {
  updateFarm((db) => {
    const cow = db.cows.find((c) => c.tag === tag)!;
    db.vaccinations.push({ id: `v-${tag}-${vaccine}`, cowId: cow.id, vaccine, date: addDays(todayISO(), -170), nextDue, createdBy: "x" });
  });
}

async function open(page: Page, path = "/dashboard") {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

test("nothing alerts before the due date: no bar, no count, but the bell lists it", async ({ page }) => {
  planGoatDose("soon", "Goat pox", addDays(todayISO(), 3));
  await open(page);
  await page.waitForLoadState("networkidle");
  await expect(bar(page)).toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName("Notifications");

  await bell(page).click();
  await expect(panel(page)).toContainText("Coming up · 1");
  await expect(panel(page)).toContainText("Goat pox · Batch 2");
  await expect(panel(page)).toContainText("in 3 days");
});

test("on the due date: a card in the bottom corner, a count on the bell, and a link to Mark done", async ({ page }) => {
  planGoatDose("ppr-today", "PPR", todayISO());
  await open(page);
  await expect(bar(page)).toContainText("1 vaccination is due today");
  // Fixed in the bottom-right corner of the window.
  const box = (await bar(page).boundingBox())!;
  const view = page.viewportSize()!;
  expect(view.height - (box.y + box.height)).toBeLessThan(40);
  expect(view.width - (box.x + box.width)).toBeLessThan(40);
  await expect(bell(page)).toHaveAccessibleName("Notifications: 1 vaccination due");
  await bar(page).getByRole("link", { name: "PPR · Batch 2" }).click();
  await expect(page).toHaveURL(/\/goats\/vaccination\/ppr-today\/done$/);
});

test("a cow's missed next dose stays until given, and opens her page to log it", async ({ page }) => {
  cowNextDue("C-014", "FMD", addDays(todayISO(), -2));
  await open(page);
  await expect(bar(page)).toContainText("1 vaccination is overdue");
  await expect(bar(page).getByRole("link", { name: /FMD · Lakshmi \(C-014\)/ })).toContainText("overdue by 2 days");
  await bell(page).click();
  await expect(panel(page)).toContainText("Overdue · 1");
  await panel(page).getByRole("link", { name: /FMD · Lakshmi/ }).click();
  const id = readFarm().cows.find((c) => c.tag === "C-014")!.id;
  await expect(page).toHaveURL(new RegExp(`/cows/${id}\\?add=vaccine$`));
  await expect(page.getByRole("heading", { name: "Log vaccination for Lakshmi" })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test("only a cow's latest dose of a vaccine counts", async ({ page }) => {
  cowNextDue("C-014", "FMD", todayISO());
  // A newer FMD dose was given since, with its next dose months away.
  updateFarm((db) => {
    const cow = db.cows.find((c) => c.tag === "C-014")!;
    db.vaccinations.push({ id: "v-newer", cowId: cow.id, vaccine: "FMD", date: todayISO(), nextDue: addDays(todayISO(), 180), createdBy: "x" });
  });
  await open(page);
  await page.waitForLoadState("networkidle");
  await expect(bar(page)).toHaveCount(0);
  await bell(page).click();
  await expect(panel(page)).toContainText("Coming up · 1");
});

test("the bell groups overdue, today and coming up, on every owner page", async ({ page }) => {
  planGoatDose("a", "PPR", todayISO());
  planGoatDose("b", "Goat pox", addDays(todayISO(), 40));
  planGoatDose("c", "Deworming", addDays(todayISO(), 1));
  cowNextDue("C-014", "FMD", addDays(todayISO(), -1));
  await open(page, "/expenses");
  await expect(bar(page)).toContainText("1 vaccination is due today, 1 overdue");
  await expect(bell(page)).toHaveAccessibleName("Notifications: 2 vaccinations due");
  await bell(page).click();
  await expect(panel(page).getByRole("heading", { level: 3 })).toHaveText(["Overdue · 1", "Due today · 1", "Coming up · 2"]);
  await expect(panel(page).getByRole("listitem")).toHaveText([/^FMD · Lakshmi/, /^PPR · Batch 2Today/, /^Deworming · Batch 2Tomorrow/, /^Goat pox/]);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(bell(page)).toBeFocused();
});

test("with nothing planned the bell says how notifications work", async ({ page }) => {
  await open(page);
  await bell(page).click();
  await expect(panel(page)).toContainText("No vaccinations planned.");
});

test("OK puts the card away for today, but a newly due dose brings it back", async ({ page }) => {
  planGoatDose("ppr", "PPR", todayISO());
  await open(page);
  await bar(page).getByRole("button", { name: "OK" }).click();
  await expect(bar(page)).toHaveCount(0);

  await open(page, "/cows");
  await page.waitForLoadState("networkidle");
  await expect(bar(page)).toHaveCount(0);
  // The bell still counts it.
  await expect(bell(page)).toHaveAccessibleName("Notifications: 1 vaccination due");

  planGoatDose("pox", "Goat pox", todayISO());
  await open(page);
  await expect(bar(page)).toContainText("2 vaccinations are due today");
});

test("recording the dose clears the alert", async ({ page }) => {
  planGoatDose("ppr", "PPR", todayISO());
  await open(page, "/goats/vaccination/ppr/done");
  await expect(bar(page)).toBeVisible();
  await page.getByRole("form", { name: "Mark dose done" }).getByRole("button", { name: "Mark done" }).click();
  await expect(page).toHaveURL(/\/goats\/vaccination\?saved=/);
  await expect(bar(page)).toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName("Notifications");
});
