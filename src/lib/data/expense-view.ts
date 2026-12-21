import "server-only";
import { listExpenses } from "@/lib/data/expenses";
import { readDb } from "@/lib/db";
import type { ExpenseMonth, ExpenseRow } from "@/lib/queries/expenses";

/** Every expense with who added it, newest first. */
export async function expenseRows(): Promise<ExpenseRow[]> {
  const [all, db] = await Promise.all([listExpenses(), readDb()]);
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  return all.map((e) => ({ ...e, addedByName: names.get(e.addedBy) ?? "Former user" }));
}

/** One month (YYYY-MM) of the list, as the Expenses screen and /api/expenses serve it. */
export async function expenseMonth(month: string, rows?: ExpenseRow[]): Promise<ExpenseMonth> {
  const all = rows ?? (await expenseRows());
  return { month, rows: all.filter((e) => e.date.slice(0, 7) === month) };
}
