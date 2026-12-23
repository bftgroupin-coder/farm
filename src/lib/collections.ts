import "server-only";
import type { Collection, IndexDescription } from "mongodb";
import { getDb } from "./mongo";
import type { FarmOptions } from "./options";
import type {
  ActivityLog,
  Cow,
  Expense,
  Goat,
  GoatVaccination,
  GoatBatch,
  HealthRecord,
  MilkRecord,
  Routine,
  SalaryPayment,
  StaffDays,
  StaffMember,
  SupplyRecord,
  TaskDone,
  User,
  Vaccination,
} from "./types";

/**
 * Farm-wide settings live in one document with a fixed _id.
 */
export interface Settings {
  _id: "farm";
  farmName: string;
  /** Settings page choices (see options.ts). */
  options?: Partial<FarmOptions>;
}

/**
 * Every collection and the record type stored in it. Records keep their own
 * string `id` (a UUID), the same as in the old JSON store, so links between
 * records (cowId, userId, …) don't change. Mongo's `_id` is left to the
 * driver and never shown to the app: read with `NO_MONGO_ID`.
 *
 * New screens add their collection here (e.g. goatVaccinations,
 * salaryPayments) together with its indexes below.
 */
export interface Collections {
  settings: Settings;
  users: User;
  cows: Cow;
  health: HealthRecord;
  vaccinations: Vaccination;
  goatBatches: GoatBatch;
  goats: Goat;
  goatVaccinations: GoatVaccination;
  milk: MilkRecord;
  supply: SupplyRecord;
  expenses: Expense;
  routines: Routine;
  taskDone: TaskDone;
  activity: ActivityLog;
  staff: StaffMember;
  salaryPayments: SalaryPayment;
  staffDays: StaffDays;
}

export type CollectionName = keyof Collections;

export async function collection<K extends CollectionName>(name: K): Promise<Collection<Collections[K]>> {
  return (await getDb()).collection<Collections[K]>(name);
}

/** Projection that drops Mongo's `_id`, so results match the app's types. */
export const NO_MONGO_ID = { projection: { _id: 0 } } as const;

/** Split changes into $set and $unset: an undefined value clears the field. */
export function toUpdate(changes: object) {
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

const byId: IndexDescription = { key: { id: 1 }, name: "id_unique", unique: true };

/** Indexes for each collection. `ensureIndexes` (scripts/db-setup.ts) creates them. */
export const INDEXES: { [K in CollectionName]: IndexDescription[] } = {
  settings: [],
  users: [byId, { key: { username: 1 }, name: "username_unique", unique: true }],
  cows: [byId, { key: { tag: 1 }, name: "tag_unique", unique: true }],
  health: [byId, { key: { cowId: 1, date: -1 }, name: "cow_date" }],
  vaccinations: [byId, { key: { cowId: 1, date: -1 }, name: "cow_date" }, { key: { nextDue: 1 }, name: "next_due" }],
  goatBatches: [byId, { key: { name: 1 }, name: "name_unique", unique: true }, { key: { purchaseDate: -1 }, name: "purchase_date" }],
  goats: [
    byId,
    { key: { tag: 1 }, name: "tag_unique", unique: true },
    { key: { batchId: 1, tag: 1 }, name: "batch_tag" },
  ],
  goatVaccinations: [byId, { key: { batchId: 1 }, name: "batch" }, { key: { due: 1 }, name: "due" }],
  milk: [byId, { key: { date: -1, session: 1 }, name: "date_session" }],
  supply: [byId, { key: { date: -1 }, name: "date" }],
  expenses: [byId, { key: { date: -1 }, name: "date" }, { key: { category: 1, date: -1 }, name: "category_date" }],
  routines: [byId],
  taskDone: [{ key: { date: 1, routineId: 1 }, name: "date_routine_unique", unique: true }],
  activity: [
    byId,
    { key: { date: -1, time: -1 }, name: "date_time" },
    { key: { userId: 1, date: -1 }, name: "user_date" },
    { key: { seen: 1 }, name: "seen" },
  ],
  staff: [byId],
  salaryPayments: [byId, { key: { date: -1 }, name: "date" }, { key: { staffId: 1, date: -1 }, name: "staff_date" }],
  staffDays: [{ key: { staffId: 1, month: 1 }, name: "staff_month_unique", unique: true }],
};
