import { queryOptions } from "@tanstack/react-query";
import type { Expense } from "@/lib/types";
import { getJson } from "./api";

/**
 * The Expenses screen's query contract, shared by the server (which hands the
 * first month over) and the browser (which fetches the others). No
 * server-only or client-only imports here.
 */

/** An expense as the list shows it: with the name of who added it. */
export type ExpenseRow = Expense & { addedByName: string };

export interface ExpenseMonth {
  month: string;
  /** Newest first. */
  rows: ExpenseRow[];
}

export const expenseQueries = {
  all: ["expenses"] as const,
  month: (month: string) =>
    queryOptions({
      queryKey: ["expenses", month] as const,
      queryFn: () => getJson<ExpenseMonth>(`/api/expenses?month=${encodeURIComponent(month)}`),
    }),
};

/** The same order as the server list: newest date first, then newest entry. */
export function sortExpenses(rows: ExpenseRow[]): ExpenseRow[] {
  return [...rows].sort((a, b) => b.date.localeCompare(a.date) || (b.addedAt ?? "").localeCompare(a.addedAt ?? ""));
}
