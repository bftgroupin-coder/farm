import "server-only";
import { mutate, readDb } from "@/lib/db";
import { FormError } from "@/lib/form";
import { collection, NO_MONGO_ID } from "@/lib/collections";
import { mongoEnabled } from "@/lib/mongo";
import type { Expense } from "@/lib/types";

/**
 * Expense records. Pages and server actions call these; nothing else touches
 * them. Stored in MongoDB when MONGODB_URI is set, otherwise in the local JSON
 * store. Bill files live on disk (data/uploads) either way; the record keeps
 * the file name.
 */

/** Fields the owner can change on a saved expense. */
export type ExpenseChanges = Pick<Expense, "date" | "category" | "section" | "description" | "amount"> & Partial<Pick<Expense, "bill">>;

interface ExpenseStore {
  list(): Promise<Expense[]>;
  get(id: string): Promise<Expense | null>;
  create(expense: Expense): Promise<void>;
  /** Returns the expense as it was before the change (to clean up a replaced bill). */
  update(id: string, changes: ExpenseChanges): Promise<Expense>;
  /** Returns the removed expense, or null if it was already gone. */
  remove(id: string): Promise<Expense | null>;
}

const local: ExpenseStore = {
  async list() {
    return (await readDb()).expenses;
  },
  async get(id) {
    return (await readDb()).expenses.find((e) => e.id === id) ?? null;
  },
  async create(expense) {
    await mutate((db) => {
      db.expenses.push(expense);
    });
  },
  async update(id, changes) {
    return mutate((db) => {
      const e = db.expenses.find((x) => x.id === id);
      if (!e) throw new FormError("That expense no longer exists.");
      const before = { ...e };
      Object.assign(e, changes);
      if (!changes.bill) e.bill = before.bill;
      return before;
    });
  },
  async remove(id) {
    return mutate((db) => {
      const e = db.expenses.find((x) => x.id === id) ?? null;
      db.expenses = db.expenses.filter((x) => x.id !== id);
      return e;
    });
  },
};

const mongo: ExpenseStore = {
  async list() {
    return (await collection("expenses")).find({}, NO_MONGO_ID).toArray();
  },
  async get(id) {
    return (await collection("expenses")).findOne({ id }, NO_MONGO_ID);
  },
  async create(expense) {
    // insertOne adds _id to the object it's given; pass a copy.
    await (await collection("expenses")).insertOne({ ...expense });
  },
  async update(id, changes) {
    // No new bill keeps the old one: leave the field out of $set.
    const { bill, ...rest } = changes;
    const before = await (await collection("expenses")).findOneAndUpdate(
      { id },
      { $set: bill ? { ...rest, bill } : rest },
      { returnDocument: "before", projection: { _id: 0 } },
    );
    if (!before) throw new FormError("That expense no longer exists.");
    return before;
  },
  async remove(id) {
    return (await collection("expenses")).findOneAndDelete({ id }, { projection: { _id: 0 } });
  },
};

const store = (): ExpenseStore => (mongoEnabled() ? mongo : local);

/** Every expense, newest first (by date, then by when it was added). */
export async function listExpenses(): Promise<Expense[]> {
  const list = await store().list();
  return list.sort((a, b) => b.date.localeCompare(a.date) || (b.addedAt ?? "").localeCompare(a.addedAt ?? ""));
}

export const getExpense = (id: string) => store().get(id);
export const createExpense = (expense: Expense) => store().create(expense);
export const updateExpense = (id: string, changes: ExpenseChanges) => store().update(id, changes);
export const removeExpense = (id: string) => store().remove(id);
