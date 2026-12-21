import { createHash } from "node:crypto";
import { copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { FarmData } from "../../src/lib/types";
import { DATA_DIR, FARM_FILE, PRISTINE_FILE } from "./paths";

export { FARM_FILE };

/** The demo owner the seed creates (src/lib/seed.ts). */
export const OWNER = { username: "owner", password: "owner123", name: "Farm Owner" } as const;

/* ── The test farm's data file ─────────────────────────────── */

/**
 * The test server re-reads its JSON file on every request, so tests can set
 * the farm up (or check what a form saved) by reading and writing it directly.
 */
export function readFarm(): FarmData {
  return JSON.parse(readFileSync(FARM_FILE, "utf8")) as FarmData;
}

export function writeFarm(data: FarmData) {
  writeFileSync(FARM_FILE, JSON.stringify(data, null, 2), "utf8");
}

export function updateFarm(fn: (data: FarmData) => void) {
  const data = readFarm();
  fn(data);
  writeFarm(data);
}

/** Back to the fresh demo farm (same owner account, so the saved login still works). */
export function resetFarm() {
  copyFileSync(PRISTINE_FILE, FARM_FILE);
  rmSync(path.join(DATA_DIR, "uploads"), { recursive: true, force: true });
}

/** Call at the top of a spec file: every file starts from the fresh demo farm. */
export function freshFarmForEachFile() {
  test.beforeAll(() => resetFarm());
}

/** Store a password-reset token for the owner, as Forgot password would, and return the link token. */
export function plantResetToken({ token = "e2e-reset-token", expiresInMinutes = 60, email = "owner@example.com" } = {}) {
  updateFarm((db) => {
    const owner = db.users.find((u) => u.role === "authority")!;
    owner.email = email;
    owner.resetTokenHash = createHash("sha256").update(token).digest("hex");
    owner.resetExpires = new Date(Date.now() + expiresInMinutes * 60_000).toISOString();
    owner.resetRequestedAt = new Date().toISOString();
  });
  return token;
}

/* ── Dates (the test server runs on Asia/Kolkata time) ───────── */

export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function thisMonth(): string {
  return todayISO().slice(0, 7);
}

/* ── Page helpers ──────────────────────────────────────────── */

export async function logIn(page: Page, username: string = OWNER.username, password: string = OWNER.password) {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/** The success / error line under an ActionForm. */
export function formMessage(page: Page) {
  return page.locator("p[aria-live=polite]");
}

/** Fails the test if the page scrolls sideways (the app must fit from 360px up). */
export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page is wider than the screen").toBeLessThanOrEqual(1);
}
