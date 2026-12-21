import "server-only";
import { collection, NO_MONGO_ID } from "@/lib/collections";
import { mutate, readDb } from "@/lib/db";
import { FormError } from "@/lib/form";
import { mongoEnabled } from "@/lib/mongo";
import type { Expense, GoatDose, GoatVaccination } from "@/lib/types";

/**
 * Goat vaccinations, one record per dose per batch (see GoatVaccination).
 * A dose with a cost has a linked "Veterinary & medicine" expense: they are
 * saved together and deleting the dose deletes the expense. On the Expenses
 * page the expense can still be edited (to attach the vet's bill): a new
 * amount becomes the dose's cost, and deleting it clears the cost. Stored in MongoDB when
 * MONGODB_URI is set, otherwise in the local JSON store.
 */

interface Extras {
  /** The linked expense for the dose's cost. */
  expense?: Expense;
  /** A planned next dose to add at the same time. */
  next?: GoatVaccination;
}

interface VaccinationStore {
  list(): Promise<GoatVaccination[]>;
  /** A new record: planned, or given straight away. */
  add(record: GoatVaccination, extras: Extras): Promise<void>;
  /** Mark a planned dose as given. Refused if it was given or deleted meanwhile. */
  complete(id: string, given: GoatDose, extras: Extras): Promise<GoatVaccination>;
  /**
   * Save an edited dose. `expense` replaces (or adds) its linked expense;
   * `removeExpense` deletes it, when the cost was cleared. Refused if the dose was deleted meanwhile.
   */
  update(record: GoatVaccination, changes: { expense?: Expense; removeExpense?: boolean }): Promise<void>;
  /** Delete a dose and its expense. Returns it, or null if already gone. */
  remove(id: string): Promise<GoatVaccination | null>;
  /** Delete every dose of a batch (and their expenses), when the batch is deleted. */
  removeForBatch(batchId: string): Promise<void>;
  /** The linked expense changed on the Expenses page: its amount, or undefined once deleted. */
  setCost(vaccinationId: string, cost: number | undefined): Promise<void>;
}

const local: VaccinationStore = {
  async list() {
    return (await readDb()).goatVaccinations;
  },
  async add(record, { expense, next }) {
    await mutate((db) => {
      if (!db.goatBatches.some((b) => b.id === record.batchId)) throw new FormError("That batch no longer exists.");
      db.goatVaccinations.push(record);
      if (next) db.goatVaccinations.push(next);
      if (expense) db.expenses.push(expense);
    });
  },
  async complete(id, given, { expense, next }) {
    return mutate((db) => {
      const v = db.goatVaccinations.find((x) => x.id === id);
      if (!v) throw new FormError("That planned dose no longer exists.");
      if (v.given) throw new FormError(`${v.vaccine} for this batch is already marked done.`);
      v.given = given;
      if (next) db.goatVaccinations.push(next);
      if (expense) db.expenses.push(expense);
      return v;
    });
  },
  async update(record, { expense, removeExpense }) {
    await mutate((db) => {
      const i = db.goatVaccinations.findIndex((x) => x.id === record.id);
      if (i < 0) throw new FormError("That dose no longer exists. Reload the page.");
      db.goatVaccinations[i] = record;
      if (removeExpense) db.expenses = db.expenses.filter((e) => e.goatVaccinationId !== record.id);
      if (expense) {
        const j = db.expenses.findIndex((e) => e.id === expense.id);
        if (j < 0) db.expenses.push(expense);
        else db.expenses[j] = expense;
      }
    });
  },
  async remove(id) {
    return mutate((db) => {
      const v = db.goatVaccinations.find((x) => x.id === id) ?? null;
      db.goatVaccinations = db.goatVaccinations.filter((x) => x.id !== id);
      db.expenses = db.expenses.filter((e) => e.goatVaccinationId !== id);
      return v;
    });
  },
  async removeForBatch(batchId) {
    await mutate((db) => {
      const ids = new Set(db.goatVaccinations.filter((v) => v.batchId === batchId).map((v) => v.id));
      db.goatVaccinations = db.goatVaccinations.filter((v) => !ids.has(v.id));
      db.expenses = db.expenses.filter((e) => !e.goatVaccinationId || !ids.has(e.goatVaccinationId));
    });
  },
  async setCost(vaccinationId, cost) {
    await mutate((db) => {
      const given = db.goatVaccinations.find((v) => v.id === vaccinationId)?.given;
      if (!given) return;
      if (cost !== undefined) given.cost = cost;
      else {
        delete given.cost;
        delete given.expenseId;
      }
    });
  },
};

const mongo: VaccinationStore = {
  async list() {
    return (await collection("goatVaccinations")).find({}, NO_MONGO_ID).toArray();
  },
  async add(record, { expense, next }) {
    // insertOne adds _id to the object it's given; pass copies.
    await (await collection("goatVaccinations")).insertOne({ ...record });
    if (next) await (await collection("goatVaccinations")).insertOne({ ...next });
    if (expense) await (await collection("expenses")).insertOne({ ...expense });
  },
  async complete(id, given, { expense, next }) {
    // Only a dose not yet given is updated, so two saves can't both complete it.
    const updated = await (await collection("goatVaccinations")).findOneAndUpdate(
      { id, given: { $exists: false } },
      { $set: { given } },
      { returnDocument: "after", projection: { _id: 0 } },
    );
    if (!updated) throw new FormError("That planned dose was already marked done or deleted. Reload the page.");
    if (next) await (await collection("goatVaccinations")).insertOne({ ...next });
    if (expense) await (await collection("expenses")).insertOne({ ...expense });
    return updated;
  },
  async update(record, { expense, removeExpense }) {
    const { matchedCount } = await (await collection("goatVaccinations")).replaceOne({ id: record.id }, { ...record });
    if (!matchedCount) throw new FormError("That dose no longer exists. Reload the page.");
    if (removeExpense) await (await collection("expenses")).deleteMany({ goatVaccinationId: record.id });
    if (expense) await (await collection("expenses")).replaceOne({ id: expense.id }, { ...expense }, { upsert: true });
  },
  async remove(id) {
    const v = await (await collection("goatVaccinations")).findOneAndDelete({ id }, { projection: { _id: 0 } });
    await (await collection("expenses")).deleteMany({ goatVaccinationId: id });
    return v;
  },
  async removeForBatch(batchId) {
    const ids = (await (await collection("goatVaccinations")).find({ batchId }, { projection: { _id: 0, id: 1 } }).toArray()).map((v) => v.id);
    if (!ids.length) return;
    await (await collection("goatVaccinations")).deleteMany({ id: { $in: ids } });
    await (await collection("expenses")).deleteMany({ goatVaccinationId: { $in: ids } });
  },
  async setCost(vaccinationId, cost) {
    await (await collection("goatVaccinations")).updateOne(
      { id: vaccinationId, given: { $exists: true } },
      cost !== undefined ? { $set: { "given.cost": cost } } : { $unset: { "given.cost": "", "given.expenseId": "" } },
    );
  },
};

const store = (): VaccinationStore => (mongoEnabled() ? mongo : local);

export const listGoatVaccinations = () => store().list();
export const addGoatVaccination = (record: GoatVaccination, extras: Extras = {}) => store().add(record, extras);
export const completeGoatVaccination = (id: string, given: GoatDose, extras: Extras = {}) => store().complete(id, given, extras);
export const updateGoatVaccination = (record: GoatVaccination, changes: { expense?: Expense; removeExpense?: boolean } = {}) => store().update(record, changes);
export const removeGoatVaccination = (id: string) => store().remove(id);
export const removeBatchVaccinations = (batchId: string) => store().removeForBatch(batchId);
export const setGoatVaccinationCost = (id: string, cost: number | undefined) => store().setCost(id, cost);
