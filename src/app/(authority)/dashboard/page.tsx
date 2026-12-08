import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Card, CardTitle, Empty, Kpi, PageSkeleton, Pill, type PillTone } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { listCows, listHealthRecords, listVaccinations } from "@/lib/data/cows";
import { listExpenses } from "@/lib/data/expenses";
import { listGoats } from "@/lib/data/goats";
import { listMilk, listSupply } from "@/lib/data/milk";
import { addDays, daysBetween, formatDate, formatLongDate, formatMonth, nowTime, todayISO, weekdayShort } from "@/lib/dates";
import { currentPregnancy, dueLabel, milkByDay, nextVaccineDue, owesCalfToSeller, sum, VACCINE_DUE_WINDOW_DAYS, type DayMilk } from "@/lib/farm";
import { litres, rupees, signedRupees } from "@/lib/format";
import { monthResult } from "@/lib/profit";
import type { Cow, Expense, HealthRecord, Vaccination } from "@/lib/types";

export const metadata: Metadata = { title: "Dashboard" };

/** Calvings this close (or overdue) show under Needs attention. */
const CALVING_WINDOW_DAYS = 14;
const MAX_ALERTS = 6;
const RECENT_EXPENSES = 5;

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-7 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

async function Dashboard() {
  await requireAuthority();
  // Everything here is "today", so it is worked out per request.
  await connection();
  const [cows, vaccinations, goats, expenses, milk, supply] = await Promise.all([
    listCows(),
    listVaccinations(),
    listGoats(),
    listExpenses(),
    listMilk(),
    listSupply(),
  ]);
  const today = todayISO();
  const month = today.slice(0, 7);

  const week = milkByDay(milk, supply, addDays(today, -6), today);
  const now = week.at(-1)!;
  const todaysExpenses = expenses.filter((e) => e.date === today);
  const goatsHere = goats.filter((g) => !g.sale);
  const batchesHere = new Set(goatsHere.map((g) => g.batchId)).size;
  const count = (l: Cow["lactation"]) => cows.filter((c) => c.lactation === l).length;

  const alerts = await needsAttention(cows, vaccinations, today);
  const result = monthResult({ cows, goats, supply, expenses }, month, today);
  const monthMilk = sum(milk.filter((m) => m.date.startsWith(month)).map((m) => m.litres));
  const recent = [...expenses]
    .sort((a, b) => b.date.localeCompare(a.date) || (b.addedAt ?? "").localeCompare(a.addedAt ?? ""))
    .slice(0, RECENT_EXPENSES);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">{formatLongDate(today)}</span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">{greeting(nowTime())}</h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/expenses" className="btn-secondary">
            Add expense
          </Link>
          <Link href="/milk" className="btn-primary">
            Record milk
          </Link>
        </div>
      </header>

      <section aria-label="Today at a glance" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Kpi label="Total cows" value={String(cows.length)} sub={plural([count("Milking"), "milking"], [count("Dry"), "dry"], [count("Heifer"), "heifer", "heifers"])} />
        <Kpi
          label="Milk today"
          value={now.total ? litres(now.total) : "—"}
          sub={now.total ? `Morning ${litres(now.morning)} · Evening ${litres(now.evening)}` : "Not recorded yet"}
        />
        <Kpi label="Supplied today" value={now.supplied ? litres(now.supplied) : "—"} sub={suppliedNote(now)} />
        <Kpi
          label="Expenses today"
          value={rupees(sum(todaysExpenses.map((e) => e.amount)))}
          sub={todaysExpenses.length ? `${todaysExpenses.length} ${todaysExpenses.length === 1 ? "entry" : "entries"}` : "Nothing added yet"}
        />
        <Kpi label="Goats on farm" value={String(goatsHere.length)} sub={goatsHere.length ? `In ${batchesHere} ${batchesHere === 1 ? "batch" : "batches"}` : "No goats right now"} />
      </section>

      <div className="flex flex-wrap gap-5">
        <Card className="flex min-w-0 flex-[2_1_480px] flex-col gap-5 p-6">
          <CardTitle action={<span className="text-[13px] text-muted">Litres per day · produced vs supplied</span>}>Milk this week</CardTitle>
          <MilkWeek days={week} today={today} />
        </Card>

        <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 p-6">
          <CardTitle action={<Link href="/cows">All cows</Link>}>Needs attention</CardTitle>
          {alerts.length ? (
            <ul className="flex flex-col gap-2">
              {alerts.slice(0, MAX_ALERTS).map((a) => (
                <li key={`${a.cow.id}-${a.tag}`}>
                  <Link
                    href={`/cows?cow=${a.cow.id}`}
                    className="flex items-start gap-3 rounded-[10px] bg-subtle p-3 text-ink no-underline hover:bg-line-soft hover:text-ink"
                  >
                    <Pill tone={a.tone}>{a.tag}</Pill>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[15px] font-semibold">
                        {a.cow.tag} · {a.cow.name}
                      </span>
                      <span className="text-[13px] text-muted">{a.note}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>All cows are healthy, with no vaccines or calvings due soon.</Empty>
          )}
          {alerts.length > MAX_ALERTS ? (
            <span className="text-[13px] text-muted">
              and {alerts.length - MAX_ALERTS} more on the <Link href="/cows">Cows</Link> page
            </span>
          ) : null}
        </Card>
      </div>

      <div className="flex flex-wrap gap-5">
        <Card className="flex min-w-0 flex-[2_1_480px] flex-col gap-3 p-6">
          <CardTitle action={<Link href="/expenses">View all</Link>}>Recent expenses</CardTitle>
          {recent.length ? (
            <ul className="flex flex-col">
              {recent.map((e) => (
                <RecentExpense key={e.id} expense={e} today={today} />
              ))}
            </ul>
          ) : (
            <Empty>No expenses yet.</Empty>
          )}
        </Card>

        <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 p-6">
          <CardTitle>{formatMonth(month)}</CardTitle>
          <dl className="flex flex-col gap-3">
            <MonthLine label="Milk produced" value={litres(monthMilk)} />
            <MonthLine label="Income" value={rupees(result.total.income)} />
            <MonthLine label="Expenses" value={rupees(result.total.expense)} />
            <MonthLine
              label={result.total.profit < 0 ? "Loss" : "Profit"}
              value={signedRupees(result.total.profit)}
              tone={result.total.profit < 0 ? "text-loss" : "text-ok-fg"}
            />
          </dl>
          <Link href="/profit" className="text-sm">
            Open Profit &amp; Loss
          </Link>
        </Card>
      </div>
    </>
  );
}

function greeting(time: string) {
  const hour = Number(time.slice(0, 2));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** "8 milking · 1 dry", skipping zeros. */
function plural(...parts: [number, string, string?][]) {
  const shown = parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : (many ?? one)}`);
  return shown.length ? shown.join(" · ") : "No cows yet";
}

function suppliedNote(day: DayMilk) {
  if (!day.supplied) return day.total ? "No supply recorded yet" : "Not recorded yet";
  const kept = day.total - day.supplied;
  return kept > 0 ? `${litres(kept)} kept for farm use` : `Worth ${rupees(day.income)}`;
}

function MonthLine({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line-soft pb-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`font-display text-xl font-semibold tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

function RecentExpense({ expense: e, today }: { expense: Expense; today: string }) {
  const when = e.date === today ? "Today" : e.date === addDays(today, -1) ? "Yesterday" : formatDate(e.date);
  return (
    <li className="flex items-center gap-3.5 border-b border-line-soft py-3 last:border-b-0">
      <span className="w-[72px] shrink-0 text-[13px] text-muted">{when}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold">{e.description || e.category}</span>
        <span className="text-[13px] text-muted">{e.category}</span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums">{rupees(e.amount)}</span>
    </li>
  );
}

/* ── Milk chart ───────────────────────────────────────────── */

const CHART_HEIGHT = 200;

/** Produced and supplied litres for each of the last seven days, as paired bars on one scale. */
function MilkWeek({ days, today }: { days: DayMilk[]; today: string }) {
  const max = Math.max(...days.flatMap((d) => [d.total, d.supplied]));
  if (max <= 0) return <Empty>No milk recorded in the last 7 days.</Empty>;
  const height = (v: number) => (v > 0 ? Math.max(2, Math.round((v / max) * CHART_HEIGHT)) : 0);

  return (
    <>
      <div className="flex items-end gap-2 border-b border-line pt-3 sm:gap-4">
        {days.map((d) => {
          const day = d.date === today ? "Today" : weekdayShort(d.date);
          return (
            <div key={d.date} className="flex flex-1 flex-col items-center justify-end gap-2" style={{ height: CHART_HEIGHT + 28 }}>
              <span className="text-xs text-muted tabular-nums">{d.total ? Math.round(d.total) : ""}</span>
              <div className="flex w-full items-end justify-center gap-1">
                <MilkBar kind="produced" value={d.total} h={height(d.total)} day={day} />
                <MilkBar kind="supplied" value={d.supplied} h={height(d.supplied)} day={day} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2 sm:gap-4">
        {days.map((d) => (
          <span key={d.date} className={`flex-1 text-center text-[13px] ${d.date === today ? "font-semibold text-ink" : "text-muted"}`}>
            {d.date === today ? "Today" : weekdayShort(d.date)}
          </span>
        ))}
      </div>
      <div className="flex gap-5 text-[13px] text-muted">
        <Key className="bg-income">Produced</Key>
        <Key className="bg-brand-soft">Supplied</Key>
      </div>
    </>
  );
}

function MilkBar({ kind, value, h, day }: { kind: "produced" | "supplied"; value: number; h: number; day: string }) {
  const label = `${day}: ${litres(value)} ${kind}`;
  return (
    <div
      tabIndex={0}
      role="img"
      aria-label={label}
      className={`group relative w-[40%] max-w-[22px] rounded-t transition-[filter] outline-offset-2 hover:brightness-110 focus-visible:brightness-110 ${
        kind === "produced" ? "bg-income" : "bg-brand-soft"
      }`}
      style={{ height: h }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 rounded-lg bg-ink px-3 py-2 text-xs whitespace-nowrap text-white shadow-lg group-hover:block group-focus-visible:block"
      >
        <span className="font-semibold">{litres(value)}</span> <span className="text-white/70">{kind} · {day}</span>
      </span>
    </div>
  );
}

function Key({ className, children }: { className: string; children: string }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className={`size-3 rounded-[3px] ${className}`} />
      {children}
    </span>
  );
}

/* ── Needs attention ──────────────────────────────────────── */

interface Alert {
  cow: Cow;
  tag: string;
  note: string;
  tone: PillTone;
  /** Lower comes first. */
  rank: number;
}

/**
 * Cows the owner should look at today: sick or under treatment, vaccines due
 * within the Cows page's window, calvings due soon, and calves waiting to be
 * sold or offered back to the seller.
 */
async function needsAttention(cows: Cow[], vaccinations: Vaccination[], today: string): Promise<Alert[]> {
  const alerts: Alert[] = [];
  const unwell = cows.filter((c) => c.health !== "Healthy");
  const records = await Promise.all(unwell.map((c) => listHealthRecords(c.id)));
  const latest = new Map<string, HealthRecord | undefined>(unwell.map((c, i) => [c.id, [...records[i]!].sort((a, b) => b.date.localeCompare(a.date))[0]]));

  for (const cow of cows) {
    if (cow.health !== "Healthy") {
      const r = latest.get(cow.id);
      alerts.push({
        cow,
        tag: cow.health === "Sick" ? "Sick" : "Treatment",
        tone: cow.health === "Sick" ? "bad" : "warn",
        note: r ? `${r.title} · ${formatDate(r.date)}` : cow.health,
        rank: cow.health === "Sick" ? 0 : 1,
      });
    }

    const vaccine = nextVaccineDue(cow.id, vaccinations);
    const vDays = vaccine ? daysBetween(today, vaccine.nextDue!) : Infinity;
    if (vaccine && vDays <= VACCINE_DUE_WINDOW_DAYS) {
      alerts.push({ cow, tag: "Vaccine due", tone: "info", note: `${vaccine.vaccine} ${dueLabel(vaccine.nextDue!, today)}`, rank: 2 + vDays / 1000 });
    }

    const p = currentPregnancy(cow);
    if (p?.stage === "pregnant") {
      const d = daysBetween(today, p.due);
      if (d <= CALVING_WINDOW_DAYS) {
        const note = d < 0 ? `Calving overdue by ${-d} day${d === -1 ? "" : "s"}` : d === 0 ? "Calving due today" : `Calving due ${formatDate(p.due)} (${d} day${d === 1 ? "" : "s"})`;
        alerts.push({ cow, tag: "Calving", tone: "violet", note, rank: 3 + d / 1000 });
      }
    } else if (p?.stage === "born") {
      const note = owesCalfToSeller(cow) ? `${p.calf?.sex ?? "Calf"} calf to offer to ${cow.seller}` : `${p.calf?.sex ?? "Calf"} calf born ${p.calf ? formatDate(p.calf.born) : ""}, not sold`;
      alerts.push({ cow, tag: "Calf to sell", tone: "neutral", note: note.trim(), rank: 4 });
    } else if (p?.stage === "offered") {
      alerts.push({ cow, tag: "Calf offered", tone: "neutral", note: `Waiting on ${cow.seller ?? "the seller"}${p.offeredOn ? ` since ${formatDate(p.offeredOn)}` : ""}`, rank: 5 });
    }
  }
  return alerts.sort((a, b) => a.rank - b.rank);
}
