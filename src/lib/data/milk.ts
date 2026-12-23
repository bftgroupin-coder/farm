import "server-only";
import { collection, NO_MONGO_ID, toUpdate } from "@/lib/collections";
import { mutate, readDb } from "@/lib/db";
import { FormError } from "@/lib/form";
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
  /** `check` sees the day's other milkings (to refuse a second "Morning"). */
  updateMilk(id: string, changes: MilkChanges, check: (others: MilkRecord[]) => void): Promise<void>;
  updateSupply(id: string, changes: SupplyChanges): Promise<void>;
}

/** A fat or SNF left undefined is cleared from the record. */
export type MilkChanges = Pick<MilkRecord, "session" | "litres" | "fat" | "snf">;
export type SupplyChanges = Pick<SupplyRecord, "buyer" | "litres" | "rate">;

const GONE = "That entry no longer exists. Reload the page.";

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
  async updateMilk(id, changes, check) {
    await mutate((db) => {
      const m = db.milk.find((x) => x.id === id);
      if (!m) throw new FormError(GONE);
      check(db.milk.filter((x) => x.date === m.date && x.id !== id));
      Object.assign(m, changes);
      if (changes.fat == null) delete m.fat;
      if (changes.snf == null) delete m.snf;
    });
  },
  async updateSupply(id, changes) {
    await mutate((db) => {
      const s = db.supply.find((x) => x.id === id);
      if (!s) throw new FormError(GONE);
      Object.assign(s, changes);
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
  async updateMilk(id, changes, check) {
    const milk = await collection("milk");
    const m = await milk.findOne({ id }, NO_MONGO_ID);
    if (!m) throw new FormError(GONE);
    check(await milk.find({ date: m.date, id: { $ne: id } }, NO_MONGO_ID).toArray());
    // Always name fat and SNF, so an emptied box clears the saved value.
    await milk.updateOne({ id }, toUpdate({ ...changes, fat: changes.fat, snf: changes.snf }));
  },
  async updateSupply(id, changes) {
    const res = await (await collection("supply")).updateOne({ id }, { $set: changes });
    if (res.matchedCount === 0) throw new FormError(GONE);
  },
};

const store = (): MilkStore => (mongoEnabled() ? mongo : local);

export const listMilk = () => store().listMilk();
export const listSupply = () => store().listSupply();
export const saveMilkEntry = (...args: Parameters<MilkStore["save"]>) => store().save(...args);
export const removeMilk = (id: string) => store().removeMilk(id);
export const removeSupply = (id: string) => store().removeSupply(id);
export const updateMilk = (...args: Parameters<MilkStore["updateMilk"]>) => store().updateMilk(...args);
export const updateSupply = (...args: Parameters<MilkStore["updateSupply"]>) => store().updateSupply(...args);
