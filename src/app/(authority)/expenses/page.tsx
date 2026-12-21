import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ExpensesView } from "@/components/expenses-view";
import { PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { expenseMonth, expenseRows } from "@/lib/data/expense-view";
import { getOptions } from "@/lib/data/settings";
import { todayISO } from "@/lib/dates";
import { monthsEnding } from "@/lib/profit";
import { expenseQueries } from "@/lib/queries/expenses";

export const metadata: Metadata = { title: "Expenses" };

const PICKER_MONTHS = 12;

export default function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <Expenses searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/**
 * Renders the month in the URL on the server and hands its data to the
 * browser's query cache. From then on the screen (ExpensesView) switches
 * month and opens expenses without coming back here.
 */
async function Expenses({ searchParams }: { searchParams: PageProps<"/expenses">["searchParams"] }) {
  const user = await requireAuthority();
  // "This month" and "Today" depend on the date.
  await connection();
  const [rows, params, options] = await Promise.all([expenseRows(), searchParams, getOptions()]);
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const months = monthsEnding(today.slice(0, 7), PICKER_MONTHS).reverse();
  const month = months.includes(one(params.month)) ? one(params.month) : months[0]!;
  // An expense from any month can be opened by link (e.g. from Profit & Loss).
  const editFallback = rows.find((e) => e.id === one(params.edit) && e.date.slice(0, 7) !== month);

  const queryClient = new QueryClient();
  queryClient.setQueryData(expenseQueries.month(month).queryKey, await expenseMonth(month, rows));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ExpensesView today={today} months={months} categories={options.expenseCategories} userName={user.name} editFallback={editFallback} />
    </HydrationBoundary>
  );
}
