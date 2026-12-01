/**
 * Prepare the MongoDB Atlas database.
 *
 *   npm run db:setup              create indexes; if the database is empty, fill it
 *   npm run db:setup -- --check   only test the connection and print document counts
 *
 * When the database is empty it is filled from data/farm.json (the old local
 * store) if that file exists, otherwise with first-run seed data (demo data
 * unless FARM_SEED_DEMO=false). A database that already has users is never
 * overwritten.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { closeClient, getDb } from "@/lib/mongo";
import { countAll, ensureIndexes, importFarmData } from "@/lib/mongo-setup";
import { buildSeed } from "@/lib/seed";
import type { FarmData } from "@/lib/types";

const JSON_STORE = path.join(process.cwd(), "data", "farm.json");

async function readJsonStore(): Promise<FarmData | null> {
  try {
    return JSON.parse(await readFile(JSON_STORE, "utf8")) as FarmData;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const db = await getDb();
  await db.command({ ping: 1 });
  console.log(`Connected to MongoDB, database "${db.databaseName}".`);

  if (!checkOnly) {
    await ensureIndexes(db);
    console.log("Indexes are in place.");

    if ((await db.collection("users").countDocuments()) > 0) {
      console.log("Database already has data; nothing imported.");
    } else {
      const fromJson = await readJsonStore();
      const data = fromJson ?? (await buildSeed(process.env.FARM_SEED_DEMO !== "false"));
      await importFarmData(db, data);
      console.log(fromJson ? `Imported ${path.relative(process.cwd(), JSON_STORE)}.` : "Filled with first-run seed data.");
    }
  }

  console.table(await countAll(db));
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(closeClient);
