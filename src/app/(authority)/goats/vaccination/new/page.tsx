import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { BackToHerd } from "@/components/cow-page";
import { GoatVaccinationForm } from "@/components/goat-vaccination-form";
import { Card, PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { vaccinationFormData } from "../form-data";

export const metadata: Metadata = { title: "Record vaccination" };

export default function NewVaccinationPage() {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <NewVaccination />
      </Suspense>
    </main>
  );
}

async function NewVaccination() {
  await requireAuthority();
  // "Today" is the default date given.
  await connection();
  const { today, batches, vaccines, givers } = await vaccinationFormData();

  return (
    <>
      <BackToHerd href="/goats/vaccination" label="Vaccination schedule" />
      <Card className="p-6">
        <GoatVaccinationForm today={today} batches={batches} vaccines={vaccines} givers={givers} asPage />
      </Card>
    </>
  );
}
