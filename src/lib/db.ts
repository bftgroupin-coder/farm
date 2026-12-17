import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { loadFarm, mutateFarm } from "./db-mongo";
import { mongoEnabled } from "./mongo";
import { buildSeed } from "./seed";
import type { FarmData } from "./types";

/**
 * A tiny JSON-file store. Good for a single farm running on one server.
 * Every write goes through `mutate`, which serialises writes so two
 * requests can't overwrite each other's changes.
 *
 * When MONGODB_URI is set the same two functions read and write MongoDB
 * Atlas instead (db-mongo.ts); run `npm run db:setup` once to create the
 * indexes and copy data/farm.json into the database.
 */

// FARM_DATA_DIR moves the store elsewhere: the Playwright tests use a
// throwaway folder so they never touch the real farm data.
export const DATA_DIR = process.env.FARM_DATA_DIR
  ? path.resolve(/* turbopackIgnore: true */ process.env.FARM_DATA_DIR)
  : path.join(/* turbopackIgnore: true */ process.cwd(), "data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "farm.json");

let writeChain: Promise<unknown> = Promise.resolve();

async function load(): Promise<FarmData> {
  try {
    const data = JSON.parse(await readFile(DB_FILE, "utf8")) as FarmData;
    // Farms created before goats were added have no goats list yet.
    data.goats ??= [];
    data.goatBatches ??= [];
    data.goatVaccinations ??= [];
    data.staff ??= [];
    data.salaryPayments ??= [];
    data.staffDays ??= [];
    return data;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    const seeded = await buildSeed(process.env.FARM_SEED_DEMO !== "false");
    await save(seeded);
    return seeded;
  }
}

async function save(data: FarmData) {
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await rename(tmp, DB_FILE);
}

/** Read the whole farm. Always call this after an auth check. */
export async function readDb(): Promise<FarmData> {
  // Farm data is live: read it per request, never at build time. Without this,
  // the clock reads inside the MongoDB driver trip Next's prerender check
  // (blocking-prerender-current-time).
  await connection();
  // Wait for in-flight writes so readers never see a half-applied change.
  await writeChain.catch(() => {});
  return mongoEnabled() ? loadFarm() : load();
}

/** Apply a change and persist it. The callback may return a value. */
export function mutate<T>(fn: (data: FarmData) => T | Promise<T>): Promise<T> {
  const run = writeChain.catch(() => {}).then(async () => {
    if (mongoEnabled()) return mutateFarm(fn);
    const data = await load();
    const result = await fn(data);
    await save(data);
    return result;
  });
  writeChain = run;
  return run;
}
