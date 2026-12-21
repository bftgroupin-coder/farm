import "server-only";
import { mutate, readDb } from "@/lib/db";
import { FormError } from "@/lib/form";
import type { Cow, FarmData } from "@/lib/types";
import type { CowStore } from "./cows";

/**
 * Cow data in the local JSON store (data/farm.json), used when MongoDB isn't
 * configured. Every write runs inside `mutate`, one at a time, so a check and
 * the change it guards can't be split by another request.
 */

const newestFirst = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);

function findCow(db: FarmData, id: string): Cow {
  const cow = db.cows.find((c) => c.id === id);
  if (!cow) throw new FormError("That cow no longer exists.");
  return cow;
}

function apply(cow: Cow, changes: Partial<Cow>) {
  for (const [key, value] of Object.entries(changes) as [keyof Cow, unknown][]) {
    if (value === undefined) delete cow[key];
    else (cow as unknown as Record<string, unknown>)[key] = value;
  }
}

const RECORD_GONE = "That record no longer exists. Reload the page.";

/** Copy changes onto a record; an undefined value removes the field. */
function setFields(record: object, changes: object) {
  const target = record as Record<string, unknown>;
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete target[key];
    else target[key] = value;
  }
}

export const localCowStore: CowStore = {
  async listCows() {
    return (await readDb()).cows;
  },

  async getCow(id) {
    return (await readDb()).cows.find((c) => c.id === id) ?? null;
  },

  async listVaccinations() {
    return (await readDb()).vaccinations.sort(newestFirst);
  },

  async listHealthRecords(cowId) {
    return (await readDb()).health.filter((h) => h.cowId === cowId).sort(newestFirst);
  },

  async createCow(cow) {
    await mutate((db) => {
      if (db.cows.some((c) => c.tag === cow.tag)) throw new FormError(`A cow with tag ${cow.tag} already exists.`);
      db.cows.push(cow);
    });
  },

  async updateCow(id, changes) {
    await mutate((db) => apply(findCow(db, id), changes));
  },

  async editCow(id, change) {
    return mutate((db) => {
      const cow = findCow(db, id);
      apply(cow, change(structuredClone(cow)));
      return cow;
    });
  },

  async setPrice(id, price) {
    return mutate((db) => {
      const cow = findCow(db, id);
      apply(cow, { price });
      return cow;
    });
  },

  async removeCow(id) {
    await mutate((db) => {
      db.cows = db.cows.filter((c) => c.id !== id);
      db.health = db.health.filter((h) => h.cowId !== id);
      db.vaccinations = db.vaccinations.filter((v) => v.cowId !== id);
    });
  },

  async addHealthRecord(record) {
    await mutate((db) => {
      findCow(db, record.cowId);
      db.health.push(record);
    });
  },

  async addVaccination(record) {
    await mutate((db) => {
      findCow(db, record.cowId);
      db.vaccinations.push(record);
    });
  },

  async updateHealthRecord(id, changes) {
    await mutate((db) => {
      const record = db.health.find((h) => h.id === id);
      if (!record) throw new FormError(RECORD_GONE);
      setFields(record, changes);
    });
  },

  async removeHealthRecord(id) {
    await mutate((db) => {
      db.health = db.health.filter((h) => h.id !== id);
    });
  },

  async updateVaccination(id, changes) {
    await mutate((db) => {
      const record = db.vaccinations.find((v) => v.id === id);
      if (!record) throw new FormError(RECORD_GONE);
      setFields(record, changes);
    });
  },

  async removeVaccination(id) {
    await mutate((db) => {
      db.vaccinations = db.vaccinations.filter((v) => v.id !== id);
    });
  },
};
