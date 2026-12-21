import "server-only";
import { collection, NO_MONGO_ID } from "@/lib/collections";
import { mutate, readDb } from "@/lib/db";
import { FormError } from "@/lib/form";
import { mongoEnabled } from "@/lib/mongo";
import type { Expense, SalaryPayment, StaffDays, StaffMember } from "@/lib/types";

/**
 * Payroll: staff members, payments to them (advance, salary, bonus) and the
 * days present the owner enters each month. Stored in MongoDB when
 * MONGODB_URI is set, otherwise in the local JSON store.
 *
 * Every payment has a linked "Staff wages" expense, so it counts in Expenses
 * and Profit & Loss. They are created together and deleted together.
 */

type Build = (payments: SalaryPayment[]) => { payment: SalaryPayment; expense: Expense };

export type StaffChanges = Pick<StaffMember, "name" | "job" | "salary" | "active">;

interface StaffStore {
  listStaff(): Promise<StaffMember[]>;
  createStaff(member: StaffMember): Promise<void>;
  updateStaff(id: string, changes: StaffChanges): Promise<void>;
  /** Delete someone with their days present. Refused while they have payments, which feed Expenses. */
  removeStaff(id: string): Promise<StaffMember | null>;
  listPayments(): Promise<SalaryPayment[]>;
  listDays(month: string): Promise<StaffDays[]>;
  setDays(entry: StaffDays): Promise<void>;
  /**
   * Save a payment with its expense. `build` gets this person's payments so far and returns the
   * records to save, or throws (e.g. paying more than is due).
   */
  recordPayment(staffId: string, build: Build): Promise<SalaryPayment>;
  /** Delete a payment and its expense. Returns the payment, or null if it was already gone. */
  removePayment(id: string): Promise<SalaryPayment | null>;
  /**
   * Correct a payment and its expense. `build` gets the payment as saved and this person's other
   * payments, and returns the corrected payment and its expense description, or throws.
   */
  updatePayment(id: string, build: UpdateBuild): Promise<SalaryPayment>;
}

type UpdateBuild = (current: SalaryPayment, others: SalaryPayment[]) => { payment: SalaryPayment; description: string };

const HAS_PAYMENTS = "This person has payments recorded, so they can't be removed. Delete those payments first, or tick “Has left the farm” instead.";
const PAYMENT_GONE = "That payment no longer exists. Reload the page.";

const local: StaffStore = {
  async listStaff() {
    return (await readDb()).staff;
  },
  async createStaff(member) {
    await mutate((db) => {
      db.staff.push(member);
    });
  },
  async updateStaff(id, changes) {
    await mutate((db) => {
      const m = db.staff.find((s) => s.id === id);
      if (!m) throw new FormError("That staff member no longer exists.");
      Object.assign(m, changes);
      if (changes.job === undefined) delete m.job;
    });
  },
  async removeStaff(id) {
    return mutate((db) => {
      const m = db.staff.find((s) => s.id === id) ?? null;
      if (db.salaryPayments.some((p) => p.staffId === id)) throw new FormError(HAS_PAYMENTS);
      db.staff = db.staff.filter((s) => s.id !== id);
      db.staffDays = db.staffDays.filter((d) => d.staffId !== id);
      return m;
    });
  },
  async listPayments() {
    return (await readDb()).salaryPayments;
  },
  async listDays(month) {
    return (await readDb()).staffDays.filter((d) => d.month === month);
  },
  async setDays(entry) {
    await mutate((db) => {
      if (!db.staff.some((s) => s.id === entry.staffId)) throw new FormError("That staff member no longer exists.");
      db.staffDays = db.staffDays.filter((d) => !(d.staffId === entry.staffId && d.month === entry.month));
      db.staffDays.push(entry);
    });
  },
  async recordPayment(staffId, build) {
    // One write: the check, the payment and its expense can't be split by another request.
    return mutate((db) => {
      if (!db.staff.some((s) => s.id === staffId)) throw new FormError("That staff member no longer exists.");
      const { payment, expense } = build(db.salaryPayments.filter((x) => x.staffId === staffId));
      db.salaryPayments.push(payment);
      db.expenses.push(expense);
      return payment;
    });
  },
  async removePayment(id) {
    return mutate((db) => {
      const p = db.salaryPayments.find((x) => x.id === id) ?? null;
      db.salaryPayments = db.salaryPayments.filter((x) => x.id !== id);
      db.expenses = db.expenses.filter((e) => e.salaryPaymentId !== id);
      return p;
    });
  },
  async updatePayment(id, build) {
    // One write: the balance check, the payment and its expense change together.
    return mutate((db) => {
      const i = db.salaryPayments.findIndex((x) => x.id === id);
      if (i < 0) throw new FormError(PAYMENT_GONE);
      const current = db.salaryPayments[i]!;
      const { payment, description } = build(
        current,
        db.salaryPayments.filter((x) => x.staffId === current.staffId && x.id !== id),
      );
      db.salaryPayments[i] = payment;
      const expense = db.expenses.find((e) => e.salaryPaymentId === id);
      if (expense) Object.assign(expense, { date: payment.date, amount: payment.amount, description });
      return payment;
    });
  },
};

const mongo: StaffStore = {
  async listStaff() {
    return (await collection("staff")).find({}, NO_MONGO_ID).toArray();
  },
  async createStaff(member) {
    await (await collection("staff")).insertOne({ ...member });
  },
  async updateStaff(id, changes) {
    const { job, ...rest } = changes;
    const res = await (await collection("staff")).updateOne({ id }, job === undefined ? { $set: rest, $unset: { job: "" } } : { $set: { ...rest, job } });
    if (res.matchedCount === 0) throw new FormError("That staff member no longer exists.");
  },
  async removeStaff(id) {
    if (await (await collection("salaryPayments")).countDocuments({ staffId: id }, { limit: 1 })) throw new FormError(HAS_PAYMENTS);
    const m = await (await collection("staff")).findOneAndDelete({ id }, { projection: { _id: 0 } });
    await (await collection("staffDays")).deleteMany({ staffId: id });
    return m;
  },
  async listPayments() {
    return (await collection("salaryPayments")).find({}, NO_MONGO_ID).toArray();
  },
  async listDays(month) {
    return (await collection("staffDays")).find({ month }, NO_MONGO_ID).toArray();
  },
  async setDays(entry) {
    await (await collection("staffDays")).replaceOne({ staffId: entry.staffId, month: entry.month }, { ...entry }, { upsert: true });
  },
  async recordPayment(staffId, build) {
    if (!(await (await collection("staff")).countDocuments({ id: staffId }, { limit: 1 }))) {
      throw new FormError("That staff member no longer exists.");
    }
    // One owner records pay, so a read-then-write check is enough here.
    const { payment, expense } = build(await (await collection("salaryPayments")).find({ staffId }, NO_MONGO_ID).toArray());
    await (await collection("salaryPayments")).insertOne({ ...payment });
    await (await collection("expenses")).insertOne({ ...expense });
    return payment;
  },
  async removePayment(id) {
    const p = await (await collection("salaryPayments")).findOneAndDelete({ id }, { projection: { _id: 0 } });
    await (await collection("expenses")).deleteMany({ salaryPaymentId: id });
    return p;
  },
  async updatePayment(id, build) {
    const payments = await collection("salaryPayments");
    const current = await payments.findOne({ id }, NO_MONGO_ID);
    if (!current) throw new FormError(PAYMENT_GONE);
    const others = await payments.find({ staffId: current.staffId, id: { $ne: id } }, NO_MONGO_ID).toArray();
    const { payment, description } = build(current, others);
    await payments.replaceOne({ id }, { ...payment });
    await (await collection("expenses")).updateMany({ salaryPaymentId: id }, { $set: { date: payment.date, amount: payment.amount, description } });
    return payment;
  },
};

const store = (): StaffStore => (mongoEnabled() ? mongo : local);

/** Everyone on the payroll, current staff first, then by name. */
export async function listStaff(): Promise<StaffMember[]> {
  const list = await store().listStaff();
  return list.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
}

/** Every payment, newest first. */
export async function listPayments(): Promise<SalaryPayment[]> {
  const list = await store().listPayments();
  return list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export const createStaff = (member: StaffMember) => store().createStaff(member);
export const updateStaff = (id: string, changes: StaffChanges) => store().updateStaff(id, changes);
export const removeStaff = (id: string) => store().removeStaff(id);
export const listDays = (month: string) => store().listDays(month);
export const setDays = (entry: StaffDays) => store().setDays(entry);
export const recordPayment = (staffId: string, build: Build) => store().recordPayment(staffId, build);
export const removePayment = (id: string) => store().removePayment(id);
export const updatePayment = (id: string, build: UpdateBuild) => store().updatePayment(id, build);
