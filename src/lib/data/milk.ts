import "server-only";
import { collection, NO_MONGO_ID } from "@/lib/collections";
import { mutate, readDb } from "@/lib/db";
import { mongoEnabled } from "@/lib/mongo";
import type { MilkRecord, SupplyRecord } from "@/lib/types";

/**
 * Milk records: each milking (date + session) and each supply to a buyer.
 * Pages and server actions call these; nothing else touches the records.
 * Stored in MongoDB when MONGODB_URI is set, otherwise in the local JSON store.
 */

interface MilkStore {
  listMilk(): Promise<MilkRecord[]>;
  listSupply(): Promise<SupplyRecord[]>;
  /**
   * Save a milking and/or a supply together. `check` sees the milkings already
   * stored and may throw a FormError (e.g. that session is already recorded).
   */
  save(entry: { milk?: MilkRecord; supply?: SupplyRecord }, check: (milk: MilkRecord[]) => void): Promise<void>;
  removeMilk(id: string): Promise<MilkRecord | null>;
  removeSupply(id: string): Promise<SupplyRecord | null>;
}

const local: MilkStore = {
  async listMilk() {
    return (await readDb()).milk;
  },
  async listSupply() {
    return (await readDb()).supply;
  },
  async save({ milk, supply }, check) {
    // Inside mutate, so the check and the write can't be split by another request.
    await mutate((db) => {
      check(db.milk);
      if (milk) db.milk.push(milk);
      if (supply) db.supply.push(supply);
    });
  },
  async removeMilk(id) {
    return mutate((db) => {
      const found = db.milk.find((m) => m.id === id) ?? null;
      db.milk = db.milk.filter((m) => m.id !== id);
      return found;
    });
  },
  async removeSupply(id) {
    return mutate((db) => {
      const found = db.supply.find((s) => s.id === id) ?? null;
      db.supply = db.supply.filter((s) => s.id !== id);
      return found;
    });
  },
};

const mongo: MilkStore = {
  async listMilk() {
    return (await collection("milk")).find({}, NO_MONGO_ID).toArray();
  },
  async listSupply() {
    return (await collection("supply")).find({}, NO_MONGO_ID).toArray();
  },
  async save({ milk, supply }, check) {
    if (milk) check(await (await collection("milk")).find({ date: milk.date, session: milk.session }, NO_MONGO_ID).toArray());
    // insertOne adds _id to the object it's given; pass copies.
    if (milk) await (await collection("milk")).insertOne({ ...milk });
    if (supply) await (await collection("supply")).insertOne({ ...supply });
  },
  async removeMilk(id) {
    return (await collection("milk")).findOneAndDelete({ id }, { projection: { _id: 0 } });
  },
  async removeSupply(id) {
    return (await collection("supply")).findOneAndDelete({ id }, { projection: { _id: 0 } });
  },
};

const store = (): MilkStore => (mongoEnabled() ? mongo : local);

export const listMilk = () => store().listMilk();
export const listSupply = () => store().listSupply();
export const saveMilkEntry = (...args: Parameters<MilkStore["save"]>) => store().save(...args);
export const removeMilk = (id: string) => store().removeMilk(id);
export const removeSupply = (id: string) => store().removeSupply(id);
