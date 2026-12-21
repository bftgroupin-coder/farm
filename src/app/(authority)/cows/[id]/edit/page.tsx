import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CowForm } from "@/components/cow-form";
import { BackToHerd, shedNames } from "@/components/cow-page";
import { Card, PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { getCow, listCows } from "@/lib/data/cows";
import { todayISO } from "@/lib/dates";

export const metadata: Metadata = { title: "Edit cow" };

export default function EditCowPage({ params, searchParams }: PageProps<"/cows/[id]/edit">) {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <EditCow params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function EditCow({ params, searchParams }: Pick<PageProps<"/cows/[id]/edit">, "params" | "searchParams">) {
  await requireAuthority();
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [cow, cows] = await Promise.all([getCow(id), listCows()]);
  if (!cow) notFound();
  const back = `/cows/${cow.id}`;

  return (
    <>
      <BackToHerd href={back} label={cow.name} />
      <Card className="p-6">
        <CowForm cow={cow} sheds={shedNames(cows)} today={todayISO()} closeHref={back} startPregnant={query.preg === "yes"} asPage />
      </Card>
    </>
  );
}
