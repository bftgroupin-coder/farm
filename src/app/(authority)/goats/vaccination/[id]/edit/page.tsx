import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BackToHerd } from "@/components/cow-page";
import { GoatVaccinationForm } from "@/components/goat-vaccination-form";
import { Card, PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { vaccinationFormData } from "../../form-data";

export const metadata: Metadata = { title: "Edit vaccination" };

export default function EditVaccinationPage({ params }: PageProps<"/goats/vaccination/[id]/edit">) {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <EditVaccination params={params} />
      </Suspense>
    </main>
  );
}

async function EditVaccination({ params }: Pick<PageProps<"/goats/vaccination/[id]/edit">, "params">) {
  await requireAuthority();
  await connection();
  const { id } = await params;
  const { today, batches, vaccines, givers, edit } = await vaccinationFormData(undefined, id);
  // Deleted, or its batch is gone: nothing to edit.
  if (!edit) notFound();

  return (
    <>
      <BackToHerd href="/goats/vaccination" label="Vaccination schedule" />
      <Card className="p-6">
        <GoatVaccinationForm today={today} batches={batches} vaccines={vaccines} givers={givers} edit={edit} asPage />
      </Card>
    </>
  );
}
