import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { deleteGoatVaccination } from "@/app/actions/goat-vaccinations";
import { SubmitButton } from "@/components/action-form";
import { BackToHerd } from "@/components/cow-page";
import { GoatTags } from "@/components/goat-tags";
import { Card, CheckIcon, DeleteSummary, ICON_BUTTON, PageSkeleton, PencilIcon, Pill, type PillTone } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { listGoatVaccinations } from "@/lib/data/goat-vaccinations";
import { listBatches, listGoats } from "@/lib/data/goats";
import { formatDate, todayISO } from "@/lib/dates";
import { rupees } from "@/lib/format";
import { goatLists, VACCINE_STATUS_LABEL, vaccineStatus, type VaccineStatus } from "@/lib/goat-vaccination";

export const metadata: Metadata = { title: "Vaccination" };

const STATUS_TONE: Record<VaccineStatus, PillTone> = { overdue: "bad", due: "warn", upcoming: "info", done: "ok" };

export default function VaccinationPage({ params }: PageProps<"/goats/vaccination/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <VaccinationDetails params={params} />
      </Suspense>
    </main>
  );
}

/** One dose: what, when, who gave it, its cost, and which goats got it and which didn't. */
async function VaccinationDetails({ params }: Pick<PageProps<"/goats/vaccination/[id]">, "params">) {
  await requireAuthority();
  await connection();
  const { id } = await params;
  const [doses, batches, goats, db] = await Promise.all([listGoatVaccinations(), listBatches(), listGoats(), readDb()]);
  const v = doses.find((x) => x.id === id);
  if (!v) notFound();

  const today = todayISO();
  const batch = batches.find((b) => b.id === v.batchId);
  const name = batch?.name ?? "Deleted batch";
  const status = vaccineStatus(v, today);
  const g = v.given;
  const { vaccinated, notVaccinated } = goatLists(v, goats);
  const long = (iso: string) => formatDate(iso, { day: "numeric", month: "long", year: "numeric" });
  const recordedBy = db.users.find((u) => u.id === (g?.recordedBy ?? v.createdBy))?.name ?? "Former user";

  return (
    <>
      <BackToHerd href="/goats/vaccination" label="Vaccination schedule" />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {name} · {g ? `Given ${long(g.date)}` : `Due ${long(v.due!)}`}
            <Pill tone={STATUS_TONE[status]}>{VACCINE_STATUS_LABEL[status]}</Pill>
          </span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">{v.vaccine}</h1>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {!g && batch ? (
            <Link href={`/goats/vaccination/${v.id}/done`} className="btn-primary gap-1.5">
              <CheckIcon />
              Mark done
            </Link>
          ) : null}
          {batch ? (
            <Link href={`/goats/vaccination/${v.id}/edit`} aria-label={`Edit ${v.vaccine} for ${name}`} title="Edit" className={`${ICON_BUTTON} text-brand`}>
              <PencilIcon />
            </Link>
          ) : null}
          <details className="flex flex-col items-end text-[13px]">
            <DeleteSummary label={`Delete ${v.vaccine} for ${name}`} />
            <form action={deleteGoatVaccination} className="mt-2 flex w-56 flex-col items-end gap-2 text-left">
              <input type="hidden" name="id" value={v.id} />
              <input type="hidden" name="returnTo" value="schedule" />
              <span className="text-muted">
                Delete {v.vaccine} for {name}?{g?.expenseId ? " Its cost also comes off Expenses." : ""}
              </span>
              <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
                Yes, delete it
              </SubmitButton>
            </form>
          </details>
        </div>
      </header>

      <Card aria-label="Details" className="flex min-w-0 flex-col gap-5 p-6">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Batch" value={name} />
          <Tile label={g ? "Date given" : "Due on"} value={long(g?.date ?? v.due!)} />
          <Tile label="Goats" value={g ? `${g.goatIds.length} of ${g.batchSize}` : `${notVaccinated.length} to vaccinate`} />
          {g ? <Tile label="Given by" value={g.by ?? "—"} /> : <Tile label="Planned by" value={recordedBy} />}
          {g ? (
            <div className="flex flex-col gap-1 rounded-[10px] bg-subtle p-3">
              <dt className="text-xs text-muted">Cost</dt>
              <dd className="font-semibold">
                {g.cost ? (
                  <>
                    {rupees(g.cost)}
                    {g.expenseId ? (
                      <>
                        {" "}
                        <Link href={`/expenses/${g.expenseId}`} className="text-sm font-normal">
                          See expense
                        </Link>
                      </>
                    ) : null}
                  </>
                ) : (
                  "—"
                )}
              </dd>
            </div>
          ) : null}
          {g ? <Tile label="Recorded by" value={recordedBy} /> : null}
        </dl>
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 md:grid-cols-2">
        {g ? (
          <>
            <Card aria-label="Vaccinated goats" className="flex min-w-0 flex-col gap-3 p-6">
              <h2 className="text-lg font-semibold">
                Vaccinated <span className="font-normal text-muted">· {vaccinated.length}</span>
              </h2>
              <GoatTags label="Vaccinated" tags={vaccinated} tone="bg-ok-bg text-ok-fg" empty="None" all />
            </Card>
            <Card aria-label="Goats not vaccinated" className="flex min-w-0 flex-col gap-3 p-6">
              <h2 className="text-lg font-semibold">
                Not vaccinated <span className="font-normal text-muted">· {notVaccinated.length}</span>
              </h2>
              <GoatTags label="Not vaccinated" tags={notVaccinated} tone="bg-bad-bg text-bad-fg" empty="None, all done" all />
            </Card>
          </>
        ) : (
          <Card aria-label="Goats to vaccinate" className="flex min-w-0 flex-col gap-3 p-6 md:col-span-2">
            <h2 className="text-lg font-semibold">
              To vaccinate <span className="font-normal text-muted">· {notVaccinated.length}</span>
            </h2>
            <GoatTags label="To vaccinate" tags={notVaccinated} tone="bg-track text-ink" empty="No goats on farm" all />
          </Card>
        )}
      </div>
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[10px] bg-subtle p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
