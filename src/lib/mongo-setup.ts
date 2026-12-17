import "server-only";
import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { INDEXES, type CollectionName, type Collections } from "./collections";
import type { FarmData, Goat, GoatBatch } from "./types";

/** Create every collection's indexes. Safe to run again: existing ones are kept. */
export async function ensureIndexes(db: Db) {
  for (const [name, indexes] of Object.entries(INDEXES)) {
    if (indexes.length) await db.collection(name).createIndexes(indexes);
  }
}

/** Number of documents in each collection. */
export async function countAll(db: Db): Promise<Record<CollectionName, number>> {
  const out = {} as Record<CollectionName, number>;
  for (const name of Object.keys(INDEXES) as CollectionName[]) {
    out[name] = await db.collection(name).countDocuments();
  }
  return out;
}

/**
 * Copy a whole farm (the old JSON store, or freshly built seed data) into
 * MongoDB. Only call this on an empty database: it inserts, never updates.
 */
export async function importFarmData(db: Db, data: FarmData) {
  const { goatBatches, goats } = withBatches(data);
  const lists: { [K in Exclude<CollectionName, "settings">]: Collections[K][] } = {
    users: data.users,
    cows: data.cows,
    health: data.health,
    vaccinations: data.vaccinations,
    goatBatches,
    goats,
    goatVaccinations: data.goatVaccinations ?? [],
    milk: data.milk,
    supply: data.supply,
    expenses: data.expenses,
    routines: data.routines,
    taskDone: data.taskDone,
    activity: data.activity,
    staff: data.staff ?? [],
    salaryPayments: data.salaryPayments ?? [],
    staffDays: data.staffDays ?? [],
  };
  await db.collection<Collections["settings"]>("settings").insertOne({ _id: "farm", farmName: data.farmName, ...(data.options ? { options: data.options } : {}) });
  for (const [name, docs] of Object.entries(lists)) {
    // insertMany adds _id to the objects it is given; pass copies.
    if (docs.length) await db.collection(name).insertMany(docs.map((d) => ({ ...d })));
  }
}

/**
 * Goats saved before batches existed have no batch. Put them in one batch per
 * purchase date ("Batch 1" is the oldest), numbered after any batches that exist.
 */
function withBatches(data: FarmData): { goatBatches: GoatBatch[]; goats: Goat[] } {
  const goatBatches = [...(data.goatBatches ?? [])];
  const goats = (data.goats ?? []).map((g) => ({ ...g }));
  const loose = goats.filter((g) => !g.batchId).sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
  const byDate = new Map<string, GoatBatch>();
  for (const goat of loose) {
    let batch = byDate.get(goat.purchaseDate);
    if (!batch) {
      batch = {
        id: randomUUID(),
        name: `Batch ${goatBatches.length + 1}`,
        purchaseDate: goat.purchaseDate,
        seller: goat.seller,
        createdBy: goat.createdBy,
        createdAt: goat.createdAt,
      };
      if (!batch.seller) delete batch.seller;
      byDate.set(goat.purchaseDate, batch);
      goatBatches.push(batch);
    }
    goat.batchId = batch.id;
  }
  return { goatBatches, goats };
}
