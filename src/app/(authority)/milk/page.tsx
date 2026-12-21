import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { MilkView } from "@/components/milk-view";
import { PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { milkDayView, milkPeriodView } from "@/lib/data/milk-view";
import { isISODate, todayISO } from "@/lib/dates";
import { readPeriod } from "@/lib/milk";
import { milkQueries } from "@/lib/queries/milk";

export const metadata: Metadata = { title: "Milk Production" };

export default function MilkPage({ searchParams }: PageProps<"/milk">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <Milk searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/**
 * Works out the period (and open day) in the URL on the server and hands it to
 * the browser's query cache. From then on MilkView switches period and opens
 * days without coming back here.
 */
async function Milk({ searchParams }: { searchParams: PageProps<"/milk">["searchParams"] }) {
  await requireAuthority();
  // Today, this week and this month depend on the date.
  await connection();
  const params = await searchParams;
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const period = readPeriod(one(params.period));
  const day = isISODate(one(params.day)) && one(params.day) <= today ? one(params.day) : null;

  const queryClient = new QueryClient();
  const [periodView, dayView] = await Promise.all([milkPeriodView(period), day ? milkDayView(day) : null]);
  queryClient.setQueryData(milkQueries.period(period).queryKey, periodView);
  if (day && dayView) queryClient.setQueryData(milkQueries.day(day).queryKey, dayView);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <MilkView today={today} />
    </HydrationBoundary>
  );
}
