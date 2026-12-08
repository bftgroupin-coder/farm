import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { deleteMilkEntry } from "@/app/actions/milk";
import { SubmitButton } from "@/components/action-form";
import { MilkForm } from "@/components/milk-form";
import { Card, Empty, Kpi, PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { listCows } from "@/lib/data/cows";
import { listMilk, listSupply } from "@/lib/data/milk";
import { readDb } from "@/lib/db";
import { isISODate, todayISO } from "@/lib/dates";
import { litres, rupees } from "@/lib/format";
import { dayLabel, milkSummary, PERIOD_LABEL, PERIODS, periodRange, readPeriod, type MilkDay, type Period } from "@/lib/milk";
import { MILK_SESSIONS, type MilkRecord, type SupplyRecord } from "@/lib/types";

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

async function Milk({ searchParams }: { searchParams: PageProps<"/milk">["searchParams"] }) {
  await requireAuthority();
  // Today, this week and this month depend on the date.
  await connection();
  const [milk, supply, cows, db, params] = await Promise.all([listMilk(), listSupply(), listCows(), readDb(), searchParams]);
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const period = readPeriod(one(params.period));
  const range = periodRange(period, today);
  const s = milkSummary(milk, supply, range.from, range.to);
  // The day whose entries are open (from any period), if a valid past date.
  const day = isISODate(one(params.day)) && one(params.day) <= today ? one(params.day) : null;

  const milking = cows.filter((c) => c.lactation === "Milking").length;
  const perCow = milking && s.daysRecorded ? s.produced / s.daysRecorded / milking : null;
  const suppliedPct = s.produced > 0 ? Math.round((s.supplied / s.produced) * 100) : null;
  const avgRate = s.supplied > 0 ? s.income / s.supplied : null;

  const href = (p: Period, d: string | null = day) => {
    const q = new URLSearchParams();
    if (p !== "week") q.set("period", p);
    if (d) q.set("day", d);
    return `/milk${q.size ? `?${q}` : ""}`;
  };

  // Past buyers, most recently supplied first, with the rate last charged.
  const buyers = new Map<string, number>();
  for (const r of [...supply].sort((a, b) => b.date.localeCompare(a.date))) if (!buyers.has(r.buyer)) buyers.set(r.buyer, r.rate);

  const formDate = day ?? today;
  const morningDone = milk.some((m) => m.date === formDate && m.session === "Morning");
  const names = new Map(db.users.map((u) => [u.id, u.name]));

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">Production &amp; supply records</span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Milk Production</h1>
        </div>
        <nav aria-label="Period" className="flex gap-1 rounded-[10px] bg-track p-1">
          {PERIODS.map((p) => {
            const on = p === period;
            return (
              <Link
                key={p}
                href={href(p)}
                scroll={false}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-lg px-4 text-sm no-underline ${
                  on ? "bg-surface font-semibold text-ink shadow-sm hover:text-ink" : "font-medium text-muted hover:text-ink"
                }`}
              >
                {PERIOD_LABEL[p]}
              </Link>
            );
          })}
        </nav>
      </header>

      <section aria-label="Summary" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Kpi label="Produced" value={litres(s.produced)} sub={range.label} />
        <Kpi label="Supplied" value={litres(s.supplied)} sub={suppliedPct == null ? range.label : `${suppliedPct}% of production`} />
        <Kpi
          label="Avg per cow"
          value={perCow == null ? "—" : litres(perCow)}
          sub={milking ? `Per day · ${milking} milking ${milking === 1 ? "cow" : "cows"}` : "No cows marked as milking"}
        />
        <Kpi label="Supply income" value={rupees(s.income)} sub={avgRate == null ? range.label : `Avg ₹${avgRate.toFixed(2).replace(/\.00$/, "")} / L`} />
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <Card aria-label="Daily records" className="min-w-0 flex-[3_1_520px] overflow-hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-5">
            <h2 className="text-xl font-semibold">Daily records</h2>
            <a href={`/milk/report?period=${period}`} download className="text-sm">
              Export
            </a>
          </div>
          {s.produced || s.supplied ? (
            <DailyTable days={[...s.days].reverse()} today={today} picked={day} link={(d) => href(period, d === day ? null : d)} total={s} />
          ) : (
            <div className="px-6 pb-6">
              <Empty>No milk recorded in this period yet ({range.label}).</Empty>
            </div>
          )}
        </Card>

        <div className="flex min-w-0 flex-[2_1_320px] flex-col gap-5">
          {day ? (
            <DayEntries
              day={day}
              today={today}
              milk={milk.filter((m) => m.date === day)}
              supply={supply.filter((r) => r.date === day)}
              names={names}
              closeHref={href(period, null)}
            />
          ) : null}
          <Card className="p-6">
            <MilkForm
              today={today}
              date={formDate}
              session={morningDone ? "Evening" : "Morning"}
              buyers={[...buyers].map(([name, rate]) => ({ name, rate }))}
            />
          </Card>
        </div>
      </div>
    </>
  );
}

function DailyTable({
  days,
  today,
  picked,
  link,
  total,
}: {
  days: MilkDay[];
  today: string;
  picked: string | null;
  link: (day: string) => string;
  total: { produced: number; supplied: number; income: number };
}) {
  const dash = <span className="text-muted">—</span>;
  const l = (n: number) => (n ? litres(n) : dash);
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[680px] border-collapse text-sm">
        <thead>
          <tr className="bg-subtle">
            <th scope="col" className="th">Date</th>
            <th scope="col" className="th text-right">Morning</th>
            <th scope="col" className="th text-right">Evening</th>
            <th scope="col" className="th text-right">Total</th>
            <th scope="col" className="th">Supplied to</th>
            <th scope="col" className="th text-right">Supplied</th>
            <th scope="col" className="th text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const on = d.date === picked;
            return (
              <tr key={d.date} className={`border-t border-line-soft ${on ? "bg-[#eef6ec]" : ""}`}>
                <th scope="row" className="td text-left font-semibold">
                  <Link
                    href={link(d.date)}
                    scroll={false}
                    aria-current={on ? "true" : undefined}
                    aria-label={`${dayLabel(d.date, today)}: ${on ? "hide" : "show"} entries`}
                    className="text-ink underline decoration-field underline-offset-4 hover:text-brand"
                  >
                    {d.date === today ? "Today" : dayLabel(d.date, today)}
                  </Link>
                </th>
                <td className="td text-right tabular-nums">{l(d.morning)}</td>
                <td className="td text-right tabular-nums">{l(d.evening)}</td>
                <td className="td text-right font-semibold tabular-nums">{l(d.total)}</td>
                <td className="td text-muted">{d.supplies.length ? d.supplies.map((x) => x.buyer).join(", ") : dash}</td>
                <td className="td text-right tabular-nums">{l(d.supplied)}</td>
                <td className="td text-right tabular-nums">{d.income ? rupees(d.income) : dash}</td>
              </tr>
            );
          })}
        </tbody>
        {days.length > 1 ? (
          <tfoot>
            <tr className="border-t-2 border-field bg-subtle font-semibold">
              <th scope="row" className="td text-left">Total</th>
              <td className="td text-right tabular-nums">{litres(days.reduce((a, d) => a + d.morning, 0))}</td>
              <td className="td text-right tabular-nums">{litres(days.reduce((a, d) => a + d.evening, 0))}</td>
              <td className="td text-right tabular-nums">{litres(total.produced)}</td>
              <td className="td" />
              <td className="td text-right tabular-nums">{litres(total.supplied)}</td>
              <td className="td text-right tabular-nums">{rupees(total.income)}</td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

/** Every entry saved for one day, so a wrong one can be deleted and entered again. */
function DayEntries({
  day,
  today,
  milk,
  supply,
  names,
  closeHref,
}: {
  day: string;
  today: string;
  milk: MilkRecord[];
  supply: SupplyRecord[];
  names: Map<string, string>;
  closeHref: string;
}) {
  const by = (id: string) => names.get(id) ?? "Former user";
  const sessions = [...milk].sort((a, b) => MILK_SESSIONS.indexOf(a.session) - MILK_SESSIONS.indexOf(b.session));
  return (
    <Card aria-label={`Entries on ${dayLabel(day, today)}`} className="flex flex-col gap-4 border-2 border-brand p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold">Entries · {day === today ? "Today" : dayLabel(day, today)}</h2>
        <Link href={closeHref} scroll={false} className="text-sm">
          Close
        </Link>
      </div>
      {milk.length || supply.length ? (
        <ul className="flex flex-col">
          {sessions.map((m) => (
            <Entry
              key={m.id}
              id={m.id}
              kind="milk"
              title={`${m.session} milking · ${litres(m.litres)}`}
              detail={`${m.fat ? `Fat ${m.fat}% · ` : ""}recorded by ${by(m.recordedBy)}`}
            />
          ))}
          {supply.map((r) => (
            <Entry
              key={r.id}
              id={r.id}
              kind="supply"
              title={`Supply to ${r.buyer} · ${litres(r.litres)}`}
              detail={`${rupees(r.litres * r.rate)} at ₹${r.rate} / L · recorded by ${by(r.recordedBy)}`}
            />
          ))}
        </ul>
      ) : (
        <Empty>Nothing recorded on this day.</Empty>
      )}
    </Card>
  );
}

function Entry({ id, kind, title, detail }: { id: string; kind: "milk" | "supply"; title: string; detail: string }) {
  return (
    <li className="flex flex-col gap-2 border-b border-line-soft py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-[13px] text-muted">{detail}</span>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted hover:text-ink">Delete</summary>
        <form action={deleteMilkEntry} className="mt-2 flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="kind" value={kind} />
          <span className="text-[13px] text-muted">{kind === "supply" ? "Its income also comes off Profit & Loss." : "Delete this milking?"}</span>
          <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
            Yes, delete it
          </SubmitButton>
        </form>
      </details>
    </li>
  );
}
