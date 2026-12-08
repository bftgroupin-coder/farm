import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { deleteGoatVaccination } from "@/app/actions/goat-vaccinations";
import { SubmitButton } from "@/components/action-form";
import { GoatVaccinationForm, type FormBatch } from "@/components/goat-vaccination-form";
import { Card, Kpi, PageSkeleton, Pill, type PillTone } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { listGoatVaccinations } from "@/lib/data/goat-vaccinations";
import { listBatches, listGoats } from "@/lib/data/goats";
import { listStaff } from "@/lib/data/staff";
import { formatDate, todayISO } from "@/lib/dates";
import { dueLabel } from "@/lib/farm";
import { rupees } from "@/lib/format";
import { VACCINE_STATUS_LABEL, VACCINE_STATUSES, vaccineDate, vaccineStatus, type VaccineStatus } from "@/lib/goat-vaccination";
import { GOAT_VACCINES, type GoatBatch, type GoatVaccination } from "@/lib/types";

export const metadata: Metadata = { title: "Goat Vaccination" };

const STATUS_TONE: Record<VaccineStatus, PillTone> = { overdue: "bad", due: "warn", upcoming: "info", done: "ok" };
const FILTER_LABEL: Record<VaccineStatus, string> = { overdue: "Overdue", due: "This week", upcoming: "Upcoming", done: "Done" };
const RANK: Record<VaccineStatus, number> = { overdue: 0, due: 1, upcoming: 2, done: 3 };

export default function GoatVaccinationPage({ searchParams }: PageProps<"/goats/vaccination">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <Vaccination searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

interface Row {
  v: GoatVaccination;
  batch: GoatBatch | undefined;
  status: VaccineStatus;
  /** Goats on the farm in the batch now (for planned doses). */
  onFarm: number;
}

async function Vaccination({ searchParams }: { searchParams: PageProps<"/goats/vaccination">["searchParams"] }) {
  await requireAuthority();
  // Overdue and due this week depend on the date.
  await connection();
  const [vaccinations, batches, goats, staff, params] = await Promise.all([listGoatVaccinations(), listBatches(), listGoats(), listStaff(), searchParams]);
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const onFarm = (batchId: string) => goats.filter((g) => g.batchId === batchId && !g.sale).length;
  const all: Row[] = vaccinations
    .map((v) => ({ v, batch: batches.find((b) => b.id === v.batchId), status: vaccineStatus(v, today), onFarm: onFarm(v.batchId) }))
    // Open doses soonest first; done ones newest first.
    .sort((a, b) => RANK[a.status] - RANK[b.status] || (a.status === "done" ? -1 : 1) * vaccineDate(a.v).localeCompare(vaccineDate(b.v)));

  const filter = (VACCINE_STATUSES as readonly string[]).includes(one(params.filter)) ? (one(params.filter) as VaccineStatus) : null;
  const rows = filter ? all.filter((r) => r.status === filter) : all;
  const count = (s: VaccineStatus) => all.filter((r) => r.status === s).length;
  const planned = all.find((r) => r.v.id === one(params.do) && r.status !== "done");

  const overdue = all.filter((r) => r.status === "overdue");
  const due = all.filter((r) => r.status === "due");
  const doneThisMonth = all.filter((r) => r.status === "done" && r.v.given!.date.slice(0, 7) === today.slice(0, 7));
  const nextUp = all.filter((r) => r.status === "due" || r.status === "upcoming").sort((a, b) => a.v.due!.localeCompare(b.v.due!))[0];
  const name = (r: Row) => r.batch?.name ?? "Deleted batch";

  const batchesOnFarm = batches.filter((b) => onFarm(b.id) > 0);
  const formBatches: FormBatch[] = batches
    .filter((b) => onFarm(b.id) > 0 || b.id === planned?.v.batchId)
    .map((b) => ({
      id: b.id,
      name: b.name,
      goats: goats.filter((g) => g.batchId === b.id).map((g) => ({ id: g.id, tag: g.tag, purchaseDate: g.purchaseDate, ...(g.sale ? { soldOn: g.sale.date } : {}) })),
    }));
  const vaccines = [...new Set([...GOAT_VACCINES, ...vaccinations.map((v) => v.vaccine)])];
  const givers = [...new Set([...vaccinations.flatMap((v) => (v.given?.by ? [v.given.by] : [])), ...staff.filter((s) => s.active).map((s) => s.name)])];

  const href = (f: VaccineStatus | null, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams(extra);
    if (f) q.set("filter", f);
    return `/goats/vaccination${q.size ? `?${q}` : ""}`;
  };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">
            {batchesOnFarm.length} {batchesOnFarm.length === 1 ? "batch" : "batches"} · {plural(goats.filter((g) => !g.sale).length, "goat")} on farm
          </span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Goat vaccination</h1>
        </div>
        <Link href="/goats" className="btn-secondary">
          View goat batches
        </Link>
      </header>

      <section aria-label="Vaccination summary" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Kpi
          label="Overdue"
          value={String(overdue.length)}
          tone={overdue.length ? "bad" : undefined}
          sub={overdue.length ? overdue.map((r) => `${name(r)} · ${r.v.vaccine}`).join(", ") : "Nothing overdue"}
        />
        <Kpi
          label="Due this week"
          value={String(due.length)}
          tone={due.length ? "warn" : undefined}
          sub={due.length ? `${plural(due.reduce((a, r) => a + r.onFarm, 0), "goat")} to vaccinate` : "Nothing due"}
        />
        <Kpi
          label="Done this month"
          value={String(doneThisMonth.length)}
          sub={`${plural(doneThisMonth.reduce((a, r) => a + r.v.given!.goatIds.length, 0), "goat")} vaccinated`}
        />
        <Kpi label="Next due" value={nextUp ? formatDate(nextUp.v.due!) : "—"} sub={nextUp ? `${name(nextUp)} · ${nextUp.v.vaccine}` : "Nothing planned"} />
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <Card aria-label="Vaccination schedule" className="min-w-0 flex-[3_1_540px] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
            <h2 className="text-xl font-semibold">Schedule by batch</h2>
            <nav aria-label="Filter by status" className="flex flex-wrap gap-1 rounded-[10px] bg-track p-1">
              {([null, ...VACCINE_STATUSES] as const).map((f) => {
                const on = f === filter;
                return (
                  <Link
                    key={f ?? "all"}
                    href={href(f)}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-9 items-center rounded-lg px-3 text-[13px] no-underline ${
                      on ? "bg-surface font-semibold text-ink shadow-sm hover:text-ink" : "font-medium text-muted hover:text-ink"
                    }`}
                  >
                    {f ? FILTER_LABEL[f] : "All"} · {f ? count(f) : all.length}
                  </Link>
                );
              })}
            </nav>
          </div>
          {rows.length ? (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="bg-subtle">
                    <th scope="col" className="th">Batch</th>
                    <th scope="col" className="th">Vaccine</th>
                    <th scope="col" className="th">Date</th>
                    <th scope="col" className="th">Goats</th>
                    <th scope="col" className="th">Status</th>
                    <th scope="col" className="th">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <ScheduleRow key={r.v.id} row={r} name={name(r)} today={today} doHref={href(filter, { do: r.v.id })} picked={r.v.id === planned?.v.id} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-6 pb-6 text-sm text-muted">
              {all.length ? "Nothing in this list." : "No vaccinations yet. Record one given, or plan the next one, with the form."}
            </p>
          )}
        </Card>

        <Card className={`min-w-0 flex-[2_1_320px] p-6 ${planned ? "border-2 border-brand shadow-[0_0_0_4px_var(--color-ok-bg)]" : ""}`}>
          <GoatVaccinationForm
            key={planned?.v.id ?? "new"}
            today={today}
            batches={formBatches}
            vaccines={vaccines}
            givers={givers}
            planned={planned ? { id: planned.v.id, batchId: planned.v.batchId, vaccine: planned.v.vaccine, dueText: dueLabel(planned.v.due!, today) } : undefined}
          />
        </Card>
      </div>
    </>
  );
}

function ScheduleRow({ row: r, name, today, doHref, picked }: { row: Row; name: string; today: string; doHref: string; picked: boolean }) {
  const g = r.v.given;
  const sub = [g?.by, g?.cost ? rupees(g.cost) : null].filter(Boolean).join(" · ");
  const when = g ? `Given ${longDate(g.date, today)}` : `Due ${longDate(r.v.due!, today)}`;
  return (
    <tr className={`border-t border-line-soft align-top ${picked ? "bg-[#eef6ec]" : ""}`}>
      <th scope="row" className="td text-left font-semibold">{name}</th>
      <td className="td">
        <span className="flex flex-col gap-0.5">
          <span>{r.v.vaccine}</span>
          {sub ? <span className="text-xs text-muted">{sub}</span> : null}
        </span>
      </td>
      <td className="td whitespace-nowrap text-muted">{when}</td>
      <td className="td whitespace-nowrap tabular-nums">{g ? `${g.goatIds.length} of ${g.batchSize}` : plural(r.onFarm, "goat")}</td>
      <td className="td">
        <Pill tone={STATUS_TONE[r.status]}>{VACCINE_STATUS_LABEL[r.status]}</Pill>
      </td>
      <td className="px-4 py-2 text-right">
        <div className="flex flex-col items-end gap-1.5">
          {!g && r.batch ? (
            <Link href={doHref} scroll={false} aria-label={`Mark ${r.v.vaccine} for ${name} as done`} className="btn-secondary btn-sm whitespace-nowrap">
              Mark done
            </Link>
          ) : null}
          <details className="text-[13px]">
            <summary className="cursor-pointer text-muted hover:text-ink">Delete</summary>
            <form action={deleteGoatVaccination} className="mt-2 flex w-56 flex-col items-end gap-2 text-left">
              <input type="hidden" name="id" value={r.v.id} />
              <span className="text-muted">
                Delete {r.v.vaccine} for {name}?{g?.expenseId ? " Its cost also comes off Expenses." : ""}
              </span>
              <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
                Yes, delete it
              </SubmitButton>
            </form>
          </details>
        </div>
      </td>
    </tr>
  );
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "19 Nov", or "19 Nov 2025" outside this year. */
function longDate(iso: string, today: string) {
  return iso.slice(0, 4) === today.slice(0, 4) ? formatDate(iso) : formatDate(iso, { day: "numeric", month: "short", year: "numeric" });
}
