import "server-only";
import type { AnyBulkWriteOperation, Document } from "mongodb";
import { INDEXES, type CollectionName, type Collections } from "./collections";
import { getDb } from "./mongo";
import type { FarmData } from "./types";

/**
 * MongoDB version of the farm store behind `readDb` / `mutate` (db.ts).
 *
 * Reads load every collection into one FarmData object, the same shape the
 * JSON store gives, so the data modules work unchanged. Writes compare the
 * changed FarmData with what was loaded and send only the records that were
 * added, changed or removed, so a write never overwrites records it did not
 * touch (e.g. cows saved through cows-mongo.ts).
 */

type ListName = Exclude<CollectionName, "settings">;

const LISTS = (Object.keys(INDEXES) as CollectionName[]).filter((n): n is ListName => n !== "settings");

/** How each record is identified. Most have an `id`; two are keyed by their fields. */
const KEYS: { [K in ListName]?: (keyof Collections[K])[] } = {
  taskDone: ["date", "routineId"],
  staffDays: ["staffId", "month"],
};

function keyFields(name: ListName): string[] {
  return (KEYS[name] as string[] | undefined) ?? ["id"];
}

function filterFor(name: ListName, doc: Document): Document {
  return Object.fromEntries(keyFields(name).map((f) => [f, doc[f]]));
}

function keyOf(name: ListName, doc: Document): string {
  return keyFields(name).map((f) => String(doc[f])).join("\u0000");
}

export async function loadFarm(): Promise<FarmData> {
  const db = await getDb();
  const [settings, ...lists] = await Promise.all([
    db.collection<Collections["settings"]>("settings").findOne({ _id: "farm" }),
    ...LISTS.map((name) => db.collection(name).find({}, { projection: { _id: 0 } }).toArray()),
  ]);
  const data = { version: 1, farmName: settings?.farmName ?? "BFT Farm", options: settings?.options } as FarmData;
  LISTS.forEach((name, i) => {
    (data as unknown as Record<string, unknown>)[name] = lists[i];
  });
  return data;
}

/** Deep copy, so the caller's changes can be compared with what was loaded. */
const snapshot = (data: FarmData): FarmData => structuredClone(data);

export async function saveChanges(before: FarmData, after: FarmData) {
  const db = await getDb();
  const writes: Promise<unknown>[] = [];

  const optionsChanged = JSON.stringify(after.options ?? {}) !== JSON.stringify(before.options ?? {});
  if (after.farmName !== before.farmName || optionsChanged) {
    writes.push(
      db.collection<Collections["settings"]>("settings").updateOne(
        { _id: "farm" },
        { $set: { farmName: after.farmName, ...(optionsChanged ? { options: after.options ?? {} } : {}) } },
        { upsert: true },
      ),
    );
  }

  for (const name of LISTS) {
    const old = new Map<string, string>();
    for (const doc of (before[name as keyof FarmData] as Document[] | undefined) ?? []) {
      old.set(keyOf(name, doc), JSON.stringify(doc));
    }
    const ops: AnyBulkWriteOperation<Document>[] = [];
    for (const doc of (after[name as keyof FarmData] as Document[] | undefined) ?? []) {
      const key = keyOf(name, doc);
      const was = old.get(key);
      old.delete(key);
      if (was === JSON.stringify(doc)) continue;
      // JSON round-trip drops undefined fields, matching what the JSON store saved.
      const plain = JSON.parse(JSON.stringify(doc)) as Document;
      ops.push({ replaceOne: { filter: filterFor(name, doc), replacement: plain, upsert: true } });
    }
    for (const was of old.values()) {
      ops.push({ deleteOne: { filter: filterFor(name, JSON.parse(was) as Document) } });
    }
    if (ops.length) writes.push(db.collection(name).bulkWrite(ops, { ordered: true }));
  }

  await Promise.all(writes);
}

export async function mutateFarm<T>(fn: (data: FarmData) => T | Promise<T>): Promise<T> {
  const before = await loadFarm();
  const data = snapshot(before);
  const result = await fn(data);
  await saveChanges(before, data);
  return result;
}
