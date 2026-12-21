import "server-only";
import { MongoServerError } from "mongodb";
import { collection, NO_MONGO_ID } from "@/lib/collections";
import { FormError } from "@/lib/form";
import type { HealthRecord, Vaccination } from "@/lib/types";
import type { CowStore } from "./cows";

/** Cow data on MongoDB: the `cows`, `health` and `vaccinations` collections. */

const DUPLICATE_KEY = 11000;
const RECORD_GONE = "That record no longer exists. Reload the page.";

/** Split changes into $set and $unset: an undefined value clears the field. */
function toUpdate(changes: object) {
  const set: Record<string, unknown> = {};
  const unset: Record<string, ""> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) unset[key] = "";
    else set[key] = value;
  }
  return {
    ...(Object.keys(set).length ? { $set: set } : {}),
    ...(Object.keys(unset).length ? { $unset: unset } : {}),
  };
}

async function assertCowExists(cowId: string) {
  if (!(await (await collection("cows")).countDocuments({ id: cowId }, { limit: 1 }))) {
    throw new FormError("That cow no longer exists.");
  }
}

export const mongoCowStore: CowStore = {
  async listCows() {
    return (await collection("cows")).find({}, NO_MONGO_ID).toArray();
  },

  async getCow(id) {
    return (await collection("cows")).findOne({ id }, NO_MONGO_ID);
  },

  async listVaccinations() {
    return (await collection("vaccinations")).find({}, NO_MONGO_ID).sort({ date: -1 }).toArray();
  },

  async listHealthRecords(cowId) {
    return (await collection("health")).find({ cowId }, NO_MONGO_ID).sort({ date: -1 }).toArray();
  },

  async createCow(cow) {
    try {
      // insertOne adds _id to the object it's given; pass a copy.
      await (await collection("cows")).insertOne({ ...cow });
    } catch (err) {
      if (err instanceof MongoServerError && err.code === DUPLICATE_KEY) {
        throw new FormError(`A cow with tag ${cow.tag} already exists.`);
      }
      throw err;
    }
  },

  async updateCow(id, changes) {
    const res = await (await collection("cows")).updateOne({ id }, toUpdate(changes));
    if (res.matchedCount === 0) throw new FormError("That cow no longer exists.");
  },

  async editCow(id, change) {
    const cows = await collection("cows");
    const current = await cows.findOne({ id }, NO_MONGO_ID);
    if (!current) throw new FormError("That cow no longer exists.");
    // One owner edits the herd, so the last write wins; no transaction needed.
    const cow = await cows.findOneAndUpdate({ id }, toUpdate(change(current)), {
      returnDocument: "after",
      projection: { _id: 0 },
    });
    if (!cow) throw new FormError("That cow no longer exists.");
    return cow;
  },

  async setPrice(id, price) {
    const cow = await (await collection("cows")).findOneAndUpdate({ id }, toUpdate({ price }), {
      returnDocument: "after",
      projection: { _id: 0 },
    });
    if (!cow) throw new FormError("That cow no longer exists.");
    return cow;
  },

  async removeCow(id) {
    await Promise.all([
      (await collection("cows")).deleteOne({ id }),
      (await collection("health")).deleteMany({ cowId: id }),
      (await collection("vaccinations")).deleteMany({ cowId: id }),
    ]);
  },

  async addHealthRecord(record: HealthRecord) {
    await assertCowExists(record.cowId);
    await (await collection("health")).insertOne({ ...record });
  },

  async addVaccination(record: Vaccination) {
    await assertCowExists(record.cowId);
    await (await collection("vaccinations")).insertOne({ ...record });
  },

  async updateHealthRecord(id, changes) {
    const res = await (await collection("health")).updateOne({ id }, toUpdate(changes));
    if (res.matchedCount === 0) throw new FormError(RECORD_GONE);
  },

  async removeHealthRecord(id) {
    await (await collection("health")).deleteOne({ id });
  },

  async updateVaccination(id, changes) {
    const res = await (await collection("vaccinations")).updateOne({ id }, toUpdate(changes));
    if (res.matchedCount === 0) throw new FormError(RECORD_GONE);
  },

  async removeVaccination(id) {
    await (await collection("vaccinations")).deleteOne({ id });
  },
};
