import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { MonthPicker } from "@/components/month-picker";
import { Breakdown, Legend, SectionBars, Trend } from "@/components/profit-charts";
import { Card, PageSkeleton } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { loadLedger } from "@/lib/data/profit";
import { formatMonth, todayISO } from "@/lib/dates";
import { rupees, signedRupees } from "@/lib/format";
import { marginText, monthResult, monthsEnding, prevMonth, SECTION_LABEL, SECTIONS, type MonthResult, type Section, type Totals } from "@/lib/profit";
import { ShareReport } from "@/components/share-report";

export const metadata: Metadata = { title: "Profit & Loss" };

/** How many months the picker offers, and how many the history and trend show. */
const PICKER_MONTHS = 12;
const HISTORY_MONTHS = 6;

const SECTION_LINK: Record<Section, { href: string; text: string }> = {
  milk: { href: "/milk", text: "Open Milk Production" },
  cows: { href: "/cows", text: "Open Cows" },
  goats: { href: "/goats", text: "Open Goats" },
};

export default function ProfitPage({ searchParams }: PageProps<"/profit">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <ProfitAndLoss searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ProfitAndLoss({ searchParams }: { searchParams: PageProps<"/profit">["searchParams"] }) {
  await requireAuthority();
  // The current month (and the headcount for it) depends on today.
  await connection();
  const [ledger, params] = await Promise.all([loadLedger(), searchParams]);
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const pickable = monthsEnding(today.slice(0, 7), PICKER_MONTHS).reverse();
  const month = pickable.includes(one(params.month)) ? one(params.month) : pickable[0]!;
  const tab = (SECTIONS as readonly string[]).includes(one(params.tab)) ? (one(params.tab) as Section) : null;

  const history = monthsEnding(month, HISTORY_MONTHS).map((m) => monthResult(ledger, m, today));
  const current = history.at(-1)!;
  const previous = history.at(-2) ?? monthResult(ledger, prevMonth(month), today);

  const href = (t: Section | null) => {
    const p = new URLSearchParams({ month });
    if (t) p.set("tab", t);
    return `/profit?${p}`;
  };
  const pick = (r: MonthResult): Totals => (tab ? r.sections[tab] : r.total);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">Income, expenses and profit by section</span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Profit &amp; Loss</h1>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <MonthPicker action="/profit" month={month} months={pickable.map((m) => ({ value: m, label: formatMonth(m) }))} keep={{ tab: tab ?? undefined }} />
          <a href={`/profit/report?month=${month}`} download className="btn-secondary">
            Download report
          </a>
          <ShareReport href={`/profit/report?month=${month}`} title={`Profit & Loss – ${formatMonth(month)}`} />
        </div>
      </header>

      <nav aria-label="Section" className="flex flex-wrap gap-1 self-start rounded-xl bg-track p-1">
        {([null, ...SECTIONS] as const).map((t) => {
          const on = t === tab;
          return (
            <Link
              key={t ?? "all"}
              href={href(t)}
              scroll={false}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-[9px] px-5 text-[15px] no-underline ${
                on ? "bg-surface font-semibold text-ink shadow-sm hover:text-ink" : "font-medium text-muted hover:text-ink"
              }`}
            >
              {t ? SECTION_LABEL[t] : "Overview"}
            </Link>
          );
        })}
      </nav>

      <Kpis now={pick(current)} before={pick(previous)} scope={tab ? `${SECTION_LABEL[tab]} · ${formatMonth(month)}` : "Milk + Cows + Goats"} />

      {tab ? <SectionView tab={tab} history={history} month={month} /> : <Overview history={history} month={month} />}

      <p className="text-[13px] text-muted">
        Whole-farm costs (expenses not marked for one section) are split by headcount this month: Milk{" "}
        {pct(current.shares.milk)}, Cows {pct(current.shares.cows)}, Goats {pct(current.shares.goats)}. A goat&rsquo;s purchase price counts in
        the month it is sold.
      </p>
    </>
  );
}

function Kpis({ now, before, scope }: { now: Totals; before: Totals; scope: string }) {
  const change = now.profit - before.profit;
  return (
    <section aria-label="Summary" className="stat-grid">
      <Tile label="Income" value={rupees(now.income)} sub={scope} />
      <Tile label="Expenses" value={rupees(now.expense)} sub={scope} />
      <Tile
        label={now.profit < 0 ? "Loss" : "Profit"}
        value={signedRupees(now.profit)}
        tone={now.profit < 0 ? "loss" : "profit"}
        sub={
          <>
            <Delta value={change} /> vs last month
          </>
        }
      />
      <Tile label="Profit margin" value={marginText(now)} sub="Profit as % of income" />
    </section>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub: React.ReactNode; tone?: "profit" | "loss" }) {
  return (
    <div className="card flex flex-col gap-2 p-5">
      <span className="text-sm font-medium text-muted">{label}</span>
      <span className={`font-display text-3xl font-semibold ${tone === "loss" ? "text-loss" : tone === "profit" ? "text-ok-fg" : ""}`}>{value}</span>
      <span className="text-[13px] text-muted">{sub}</span>
    </div>
  );
}

/** ▲ ₹1,200 / ▼ ₹1,200, green when profit went up. */
function Delta({ value }: { value: number }) {
  const up = Math.round(value) >= 0;
  return (
    <span className={`font-semibold ${up ? "text-ok-fg" : "text-loss"}`}>
      <span aria-hidden="true">{up ? "▲" : "▼"} </span>
      <span className="sr-only">{up ? "up " : "down "}</span>
      {rupees(Math.abs(value))}
    </span>
  );
}

function Money({ value, strong = false }: { value: number; strong?: boolean }) {
  return <span className={`tabular-nums ${strong ? "font-semibold" : ""} ${value < 0 ? "text-loss" : "text-ok-fg"}`}>{signedRupees(value)}</span>;
}

function Overview({ history, month }: { history: MonthResult[]; month: string }) {
  const current = history.at(-1)!;
  const previous = history.at(-2);
  const max = Math.max(...SECTIONS.flatMap((s) => [current.sections[s].income, current.sections[s].expense]));
  const rows: { name: string; now: Totals; before?: Totals; total?: boolean }[] = [
    ...SECTIONS.map((s) => ({ name: SECTION_LABEL[s], now: current.sections[s], before: previous?.sections[s] })),
    { name: "Total", now: current.total, before: previous?.total, total: true },
  ];

  return (
    <>
      <Card className="flex flex-col gap-5 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold">Income vs expense by section</h2>
          <Legend />
        </div>
        {SECTIONS.map((s) => {
          const r = current.sections[s];
          return (
            <div key={s} className="flex flex-col gap-2 border-b border-line-soft pb-4 last:border-b-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/profit?month=${month}&tab=${s}`} scroll={false} className="text-base font-semibold text-ink no-underline hover:underline">
                  {SECTION_LABEL[s]}
                </Link>
                <span className="text-sm text-muted">
                  {r.profit < 0 ? "Loss" : "Profit"} <Money value={r.profit} strong />
                </span>
              </div>
              <SectionBars name={SECTION_LABEL[s]} income={r.income} expense={r.expense} max={max} />
            </div>
          );
        })}
      </Card>

      <Card aria-label="Section comparison" className="overflow-hidden">
        <h2 className="px-6 py-5 text-xl font-semibold">Comparison · {formatMonth(month)}</h2>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="bg-subtle">
                <th scope="col" className="th">Section</th>
                <th scope="col" className="th text-right">Income</th>
                <th scope="col" className="th text-right">Expense</th>
                <th scope="col" className="th text-right">Profit</th>
                <th scope="col" className="th text-right">Margin</th>
                <th scope="col" className="th text-right">Profit vs last month</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                return (
                  <tr key={r.name} className={r.total ? "border-t-2 border-field bg-subtle" : "border-t border-line-soft"}>
                    <th scope="row" className="td text-left font-semibold">{r.name}</th>
                    <td className="td text-right tabular-nums">{rupees(r.now.income)}</td>
                    <td className="td text-right tabular-nums">{rupees(r.now.expense)}</td>
                    <td className="td text-right">
                      <Money value={r.now.profit} strong />
                    </td>
                    <td className="td text-right tabular-nums">{marginText(r.now)}</td>
                    <td className="td text-right">{r.before ? <Delta value={r.now.profit - r.before.profit} /> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card aria-label="Month by month profit" className="overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-5">
          <h2 className="text-xl font-semibold">Month-by-month profit</h2>
          <span className="text-[13px] text-muted">Last {history.length} months · selected month highlighted</span>
        </div>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="bg-subtle">
                <th scope="col" className="th">Month</th>
                {SECTIONS.map((s) => (
                  <th key={s} scope="col" className="th text-right">
                    {SECTION_LABEL[s]}
                  </th>
                ))}
                <th scope="col" className="th text-right">Total profit</th>
              </tr>
            </thead>
            <tbody>
              {[...history].reverse().map((h) => (
                <tr key={h.month} aria-current={h.month === month ? "true" : undefined} className={`border-t border-line-soft ${h.month === month ? "bg-[#eef6ec]" : ""}`}>
                  <th scope="row" className="td text-left font-semibold">
                    <Link href={`/profit?month=${h.month}`} scroll={false} className="text-ink no-underline hover:underline">
                      {formatMonth(h.month)}
                    </Link>
                  </th>
                  {SECTIONS.map((s) => (
                    <td key={s} className="td text-right">
                      <Money value={h.sections[s].profit} />
                    </td>
                  ))}
                  <td className="td text-right">
                    <Money value={h.total.profit} strong />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function SectionView({ tab, history, month }: { tab: Section; history: MonthResult[]; month: string }) {
  const r = history.at(-1)!.sections[tab];
  const name = SECTION_LABEL[tab];
  return (
    <>
      <div className="flex flex-wrap items-stretch gap-5">
        <Breakdown title="Income" kind="income" lines={r.incomeLines} total={r.income} empty={`No income from ${name.toLowerCase()} in ${formatMonth(month)}.`} />
        <Breakdown title="Expenses" kind="expense" lines={r.expenseLines} total={r.expense} empty={`No expenses for ${name.toLowerCase()} in ${formatMonth(month)}.`} />
      </div>

      <Card className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold">
            {name} · last {history.length} months
          </h2>
          <Legend />
        </div>
        <Trend
          name={name}
          points={history.map((h) => ({
            label: formatMonthShort(h.month),
            longLabel: formatMonth(h.month),
            income: h.sections[tab].income,
            expense: h.sections[tab].expense,
            selected: h.month === month,
          }))}
        />
        <Link href={SECTION_LINK[tab].href} className="self-start text-sm">
          {SECTION_LINK[tab].text}
        </Link>
      </Card>
    </>
  );
}

function formatMonthShort(ym: string) {
  return new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
}

function pct(share: number) {
  return `${Math.round(share * 100)}%`;
}
