import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CowForm } from "@/components/cow-form";
import { HerdView } from "@/components/herd-view";
import { Card, PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { herdView } from "@/lib/data/herd-view";
import { todayISO } from "@/lib/dates";
import { cowQueries } from "@/lib/queries/cows";

export const metadata: Metadata = { title: "Cows" };

export default function CowsPage({ searchParams }: PageProps<"/cows">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <Herd searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** Works out the herd on the server and hands it to the browser, where HerdView searches and filters it. */
async function Herd({ searchParams }: { searchParams: PageProps<"/cows">["searchParams"] }) {
  await requireAuthority();
  // "Today" (ages, vaccines due) is per request: keep it out of prefetch renders.
  await connection();
  const [herd, params] = await Promise.all([herdView(), searchParams]);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  // Old links (/cows?cow=…) open the cow's own page now.
  const linked = one(params.cow);
  if (linked && herd.rows.some((c) => c.id === linked)) redirect(`/cows/${linked}${one(params.add) === "edit" ? "/edit" : ""}`);

  if (!herd.rows.length) {
    return (
      <>
        <header className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">0 cows · 0 milking · 0 dry</span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Cows</h1>
        </header>
        <Card as="aside" aria-label="Add cow" className="w-full max-w-[560px] p-6">
          <p className="mb-5 text-sm text-muted">No cows yet. Add the first one to start the herd.</p>
          <CowForm sheds={[]} today={todayISO()} />
        </Card>
      </>
    );
  }

  const queryClient = new QueryClient();
  queryClient.setQueryData(cowQueries.herd().queryKey, herd);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <HerdView />
    </HydrationBoundary>
  );
}
