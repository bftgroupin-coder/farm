import "server-only";
import { mongoEnabled } from "@/lib/mongo";
import type { Cow, HealthRecord, Vaccination } from "@/lib/types";
import { localCowStore } from "./cows-local";
import { mongoCowStore } from "./cows-mongo";

/**
 * Cow data: the herd, health records and vaccinations. Pages and server
 * actions call these; nothing else touches the records.
 *
 * Stored in MongoDB when MONGODB_URI is set (see .env.example and
 * `npm run db:setup`), otherwise in the local JSON store for demos.
 */

/** Fields the owner can change after a cow is added. Undefined clears the field. */
export type CowChanges = Partial<Omit<Cow, "id" | "tag" | "createdAt">>;

export interface CowStore {
  listCows(): Promise<Cow[]>;
  getCow(id: string): Promise<Cow | null>;
  listVaccinations(): Promise<Vaccination[]>;
  listHealthRecords(cowId: string): Promise<HealthRecord[]>;
  createCow(cow: Cow): Promise<void>;
  updateCow(id: string, changes: CowChanges): Promise<void>;
  /**
   * Change a cow based on how she is now: `change` gets a copy of the stored
   * cow and returns the changes (or throws a FormError). Returns the updated cow.
   */
  editCow(id: string, change: (cow: Cow) => CowChanges): Promise<Cow>;
  /** Set or (with undefined) clear a cow's price. Returns the updated cow. */
  setPrice(id: string, price: number | undefined): Promise<Cow>;
  removeCow(id: string): Promise<void>;
  addHealthRecord(record: HealthRecord): Promise<void>;
  addVaccination(record: Vaccination): Promise<void>;
}

const store = (): CowStore => (mongoEnabled() ? mongoCowStore : localCowStore);

/** The herd in tag order (C-003, C-008, … C-036). */
export async function listCows(): Promise<Cow[]> {
  const cows = await store().listCows();
  return cows.sort((a, b) => a.tag.localeCompare(b.tag, "en", { numeric: true }));
}

export const getCow = (id: string) => store().getCow(id);
/** Every vaccination on the farm, newest first. The herd list needs them all to work out who is due. */
export const listVaccinations = () => store().listVaccinations();
/** One cow's health records, newest first. */
export const listHealthRecords = (cowId: string) => store().listHealthRecords(cowId);
export const createCow = (cow: Cow) => store().createCow(cow);
export const updateCow = (id: string, changes: CowChanges) => store().updateCow(id, changes);
export const editCow = (id: string, change: (cow: Cow) => CowChanges) => store().editCow(id, change);
export const setPrice = (id: string, price: number | undefined) => store().setPrice(id, price);
/** Delete a cow with its health records and vaccinations. */
export const removeCow = (id: string) => store().removeCow(id);
export const addHealthRecord = (record: HealthRecord) => store().addHealthRecord(record);
export const addVaccination = (record: Vaccination) => store().addVaccination(record);
