import type { ReactNode } from "react";
import { rupees, signedRupees } from "@/lib/format";
import type { Line } from "@/lib/profit";

/**
 * Charts on the Profit & Loss page. Server-rendered HTML/CSS: every value is
 * printed or in a table, and each mark also shows a tooltip on hover and on
 * keyboard focus. Income is green, expense amber; text never takes the series
 * colour.
 */

export function Legend() {
  return (
    <div className="flex gap-5 text-[13px] text-muted">
      <LegendKey className="bg-income">Income</LegendKey>
      <LegendKey className="bg-expense">Expense</LegendKey>
    </div>
  );
}

function LegendKey({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className={`size-3 rounded-[3px] ${className}`} />
      {children}
    </span>
  );
}

/** A small dark readout above its mark on hover / focus. The value leads, the label follows. */
function Tip({ rows }: { rows: { key?: "income" | "expense"; label: string; value: string }[] }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 flex-col gap-1 rounded-lg bg-ink px-3 py-2 text-xs whitespace-nowrap text-white shadow-lg group-hover:flex group-focus-visible:flex"
    >
      {rows.map((r) => (
        <span key={r.label} className="flex items-center gap-2">
          {r.key ? <span className={`h-0.5 w-3 rounded-full ${r.key === "income" ? "bg-income" : "bg-expense"}`} /> : null}
          <span className="font-semibold">{r.value}</span>
          <span className="text-white/70">{r.label}</span>
        </span>
      ))}
    </span>
  );
}

/** One section's income and expense as two bars on a shared scale (max = the largest bar on the chart). */
export function SectionBars({ name, income, expense, max }: { name: string; income: number; expense: number; max: number }) {
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)_96px] items-center gap-x-3 gap-y-1.5 text-[13px]">
      <Bar label="Income" kind="income" value={income} max={max} section={name} />
      <Bar label="Expense" kind="expense" value={expense} max={max} section={name} />
    </div>
  );
}

function Bar({ label, kind, value, max, section }: { label: string; kind: "income" | "expense"; value: number; max: number; section: string }) {
  const pct = max > 0 ? Math.max(0, (value / max) * 100) : 0;
  return (
    <>
      <span className="text-muted">{label}</span>
      <div className="h-3.5 rounded bg-bar-track">
        <div
          tabIndex={0}
          role="img"
          aria-label={`${section} ${label.toLowerCase()} ${rupees(value)}`}
          className={`group relative h-full rounded-r transition-[filter] outline-offset-2 hover:brightness-110 focus-visible:brightness-110 ${kind === "income" ? "bg-income" : "bg-expense"}`}
          style={{ width: `${pct}%`, minWidth: value > 0 ? 2 : 0 }}
        >
          <Tip rows={[{ key: kind, label: `${section} ${label.toLowerCase()}`, value: rupees(value) }]} />
        </div>
      </div>
      <span className="text-right font-semibold tabular-nums">{rupees(value)}</span>
    </>
  );
}

/** Where a section's income or expense came from, largest first, each as a share of the total. */
export function Breakdown({ title, kind, lines, total, empty }: { title: string; kind: "income" | "expense"; lines: Line[]; total: number; empty: string }) {
  return (
    <section aria-label={title} className="card flex min-w-0 flex-[1_1_340px] flex-col gap-3.5 p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        <span className="font-semibold tabular-nums">{rupees(total)}</span>
      </div>
      {lines.length ? (
        <ul className="flex flex-col gap-3.5">
          {lines.map((l) => {
            const pct = total > 0 ? Math.round((l.amount / total) * 100) : 0;
            return (
              <li key={l.name} className="flex flex-col gap-1.5">
                <div className="flex justify-between gap-3 text-sm">
                  <span>{l.name}</span>
                  <span className="font-semibold tabular-nums">
                    {rupees(l.amount)} <span className="font-normal text-muted">· {pct}%</span>
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-line-soft">
                  <div className={`h-full rounded-full ${kind === "income" ? "bg-income" : "bg-expense"}`} style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
    </section>
  );
}

export interface TrendPoint {
  /** "Nov" */
  label: string;
  /** "November 2026" */
  longLabel: string;
  income: number;
  expense: number;
  selected: boolean;
}

/** Income and expense per month as paired columns; profit printed under each month. */
export function Trend({ name, points }: { name: string; points: TrendPoint[] }) {
  const max = Math.max(1, ...points.flatMap((p) => [p.income, p.expense]));
  const h = (v: number) => `${Math.max(0, (v / max) * 100)}%`;
  return (
    <div className="flex flex-col gap-2">
      <div role="list" aria-label={`${name} income and expense for the last ${points.length} months`} className="flex h-[220px] items-end gap-1 border-b border-line sm:gap-4">
        {points.map((p) => (
          <div
            key={p.longLabel}
            role="listitem"
            tabIndex={0}
            aria-label={`${p.longLabel}: income ${rupees(p.income)}, expense ${rupees(p.expense)}, ${p.income - p.expense < 0 ? "loss" : "profit"} ${signedRupees(p.income - p.expense)}`}
            className={`group relative flex h-full flex-1 items-end justify-center gap-0.5 rounded-t-md pt-2 outline-offset-2 hover:bg-subtle ${p.selected ? "bg-[#f1f7ef] hover:bg-[#f1f7ef]" : ""}`}
          >
            <div className="w-[38%] max-w-6 rounded-t bg-income group-hover:brightness-110" style={{ height: h(p.income), minHeight: p.income > 0 ? 2 : 0 }} />
            <div className="w-[38%] max-w-6 rounded-t bg-expense group-hover:brightness-110" style={{ height: h(p.expense), minHeight: p.expense > 0 ? 2 : 0 }} />
            <Tip
              rows={[
                { label: p.longLabel, value: "" },
                { key: "income", label: "Income", value: rupees(p.income) },
                { key: "expense", label: "Expense", value: rupees(p.expense) },
                { label: p.income - p.expense < 0 ? "Loss" : "Profit", value: signedRupees(p.income - p.expense) },
              ]}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex gap-1 sm:gap-4">
        {points.map((p) => {
          const profit = p.income - p.expense;
          return (
            <div key={p.longLabel} className="flex flex-1 flex-col items-center gap-0.5 text-center">
              <span className="text-[13px] font-semibold">{p.label}</span>
              {/* Too wide for six columns on a phone; the readout and the table carry it there. */}
              <span className={`hidden text-xs font-semibold tabular-nums sm:block ${profit < 0 ? "text-loss" : "text-ok-fg"}`}>{signedRupees(profit)}</span>
            </div>
          );
        })}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted hover:text-ink">View as table</summary>
        <div className="relative mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-subtle">
                <th scope="col" className="th">Month</th>
                <th scope="col" className="th text-right">Income</th>
                <th scope="col" className="th text-right">Expense</th>
                <th scope="col" className="th text-right">Profit</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.longLabel} className="border-t border-line-soft">
                  <th scope="row" className="td text-left font-semibold">{p.longLabel}</th>
                  <td className="td text-right tabular-nums">{rupees(p.income)}</td>
                  <td className="td text-right tabular-nums">{rupees(p.expense)}</td>
                  <td className="td text-right tabular-nums">{signedRupees(p.income - p.expense)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
