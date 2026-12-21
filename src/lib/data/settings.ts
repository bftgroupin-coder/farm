import "server-only";
import { connection } from "next/server";
import { collection } from "@/lib/collections";
import { mutate, readDb } from "@/lib/db";
import { mongoEnabled } from "@/lib/mongo";
import { withDefaults, type FarmOptions } from "@/lib/options";

/**
 * Farm name and the Settings page choices. On MongoDB this reads only the one
 * settings document, so forms can call it without loading the whole farm.
 */
export async function getFarmSettings(): Promise<{ farmName: string; options: FarmOptions }> {
  if (mongoEnabled()) {
    await connection();
    const doc = await (await collection("settings")).findOne({ _id: "farm" });
    return { farmName: doc?.farmName ?? "BFT Farm", options: withDefaults(doc?.options) };
  }
  const db = await readDb();
  return { farmName: db.farmName, options: withDefaults(db.options) };
}

export async function getOptions(): Promise<FarmOptions> {
  return (await getFarmSettings()).options;
}

/** Save some of the options; the rest keep their saved (or default) values. */
export async function saveOptions(changes: Partial<FarmOptions>): Promise<void> {
  await mutate((db) => {
    db.options = { ...db.options, ...changes };
  });
}

/** Put one option back to its default. */
export async function resetOption(key: keyof FarmOptions): Promise<void> {
  await mutate((db) => {
    if (!db.options) return;
    const rest = { ...db.options };
    delete rest[key];
    db.options = rest;
  });
}
