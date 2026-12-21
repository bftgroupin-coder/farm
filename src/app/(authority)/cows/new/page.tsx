import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CowForm } from "@/components/cow-form";
import { BackToHerd, shedNames } from "@/components/cow-page";
import { Card, PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { listCows } from "@/lib/data/cows";
import { todayISO } from "@/lib/dates";

export const metadata: Metadata = { title: "Add cow" };

export default function NewCowPage() {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <NewCow />
      </Suspense>
    </main>
  );
}

async function NewCow() {
  await requireAuthority();
  await connection();
  const cows = await listCows();

  return (
    <>
      <BackToHerd />
      <Card className="p-6">
        <CowForm sheds={shedNames(cows)} today={todayISO()} closeHref="/cows" asPage />
      </Card>
    </>
  );
}
