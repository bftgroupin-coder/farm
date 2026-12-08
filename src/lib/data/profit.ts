import "server-only";
import type { Ledger } from "@/lib/profit";
import { listCows } from "./cows";
import { listExpenses } from "./expenses";
import { listGoats } from "./goats";
import { listSupply } from "./milk";

/**
 * Everything Profit & Loss reads. It never writes. Cows, expenses and milk
 * supply come from their stores (MongoDB or local); goats are still kept only
 * in the local JSON store.
 */
export async function loadLedger(): Promise<Ledger> {
  const [cows, goats, expenses, supply] = await Promise.all([listCows(), listGoats(), listExpenses(), listSupply()]);
  return { cows, goats, supply, expenses };
}
