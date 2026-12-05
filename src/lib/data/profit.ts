import "server-only";
import { readDb } from "@/lib/db";
import type { Ledger } from "@/lib/profit";
import { listCows } from "./cows";
import { listExpenses } from "./expenses";
import { listGoats } from "./goats";

/**
 * Everything Profit & Loss reads. It never writes. Cows and expenses come
 * from their stores (MongoDB or local); goats and milk supply are still kept
 * only in the local JSON store, so they are read from there until their
 * screens get a MongoDB store of their own.
 */
export async function loadLedger(): Promise<Ledger> {
  const [cows, goats, expenses, db] = await Promise.all([listCows(), listGoats(), listExpenses(), readDb()]);
  return { cows, goats, supply: db.supply, expenses };
}
