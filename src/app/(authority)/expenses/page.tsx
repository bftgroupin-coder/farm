import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { deleteExpense } from "@/app/actions/expenses";
import { SubmitButton } from "@/components/action-form";
import { ExpenseForm } from "@/components/expense-form";
import { MonthPicker } from "@/components/month-picker";
import { Card, Empty, PageSkeleton, Pill } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { listExpenses } from "@/lib/data/expenses";
import { readDb } from "@/lib/db";
import { formatDate, formatMonth, todayISO } from "@/lib/dates";
import { sum } from "@/lib/farm";
import { rupees } from "@/lib/format";
import { monthsEnding } from "@/lib/profit";
import { EXPENSE_SECTION_LABEL, type Expense, type ExpenseCategory } from "@/lib/types";

export const metadata: Metadata = { title: "Expenses" };

const PICKER_MONTHS = 12;

/** Short names for the table, where the full category would wrap. */
const SHORT_CATEGORY: Partial<Record<ExpenseCategory, string>> = {
  "Veterinary & medicine": "Veterinary",
  "Repairs & maintenance": "Repairs",
  "Electricity & water": "Utilities",
};

export default function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <Expenses searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Expenses({ searchParams }: { searchParams: PageProps<"/expenses">["searchParams"] }) {
  await requireAuthority();
  // "This month" and "Today" depend on the date.
  await connection();
  const [all, db, params] = await Promise.all([listExpenses(), readDb(), searchParams]);
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const pickable = monthsEnding(today.slice(0, 7), PICKER_MONTHS).reverse();
  const month = pickable.includes(one(params.month)) ? one(params.month) : pickable[0]!;
  const isCurrent = month === pickable[0];
  const listHref = isCurrent ? "/expenses" : `/expenses?month=${month}`;
  const editHref = (id: string) => `${listHref}${isCurrent ? "?" : "&"}edit=${id}`;

  const shown = all.filter((e) => e.date.slice(0, 7) === month);
  // An expense from any month can be edited (the link may come from elsewhere).
  const editing = all.find((e) => e.id === one(params.edit) && !e.salaryPaymentId);
  const names = new Map(db.users.map((u) => [u.id, u.name]));

  const spent = sum(shown.map((e) => e.amount));
  const spentToday = sum(shown.filter((e) => e.date === today).map((e) => e.amount));
  const pending = shown.filter((e) => !e.bill).length;
  const byCategory = [...Map.groupBy(shown, (e) => e.category)]
    .map(([name, list]) => ({ name, amount: sum(list.map((e) => e.amount)) }))
    .sort((a, b) => b.amount - a.amount);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">{formatMonth(month)}</span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Expenses</h1>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <MonthPicker action="/expenses" month={month} months={pickable.map((m) => ({ value: m, label: formatMonth(m) }))} />
          <a href={`/expenses/report?month=${month}`} download className="btn-secondary">
            Download report
          </a>
        </div>
      </header>

      <div className="flex flex-wrap items-stretch gap-5">
        <Card className="flex min-w-0 flex-[2_1_460px] flex-col gap-5 p-6" aria-label="Spending summary">
          <dl className="flex flex-wrap gap-8">
            <Stat label={isCurrent ? "Spent this month" : `Spent in ${formatMonth(month)}`} value={rupees(spent)} />
            {isCurrent ? <Stat label="Today" value={rupees(spentToday)} /> : null}
            <Stat label="Bills pending" value={String(pending)} warn={pending > 0} />
          </dl>
          <section aria-labelledby="by-category" className="flex flex-col gap-3.5">
            <h2 id="by-category" className="text-[15px] font-semibold">
              By category
            </h2>
            {byCategory.length ? (
              <ul className="flex flex-col gap-3.5">
                {byCategory.map((c) => {
                  const pct = spent > 0 ? Math.round((c.amount / spent) * 100) : 0;
                  return (
                    <li key={c.name} className="flex flex-col gap-1.5">
                      <div className="flex justify-between gap-3 text-sm">
                        <span>{c.name}</span>
                        <span className="font-semibold tabular-nums">
                          {rupees(c.amount)} <span className="font-normal text-muted">· {pct}%</span>
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-line-soft">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nothing spent in {formatMonth(month)} yet.</p>
            )}
          </section>
        </Card>

        <div
          className={`card flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-6 ${editing ? "border-2 border-brand shadow-[0_0_0_4px_var(--color-ok-bg)]" : ""}`}
        >
          <ExpenseForm key={editing?.id ?? "new"} expense={editing} today={today} returnTo={listHref} />
          {editing ? <DeleteExpense expense={editing} returnTo={listHref} /> : null}
        </div>
      </div>

      <Card aria-label="Expenses this month" className="overflow-hidden">
        <h2 className="px-6 py-5 text-xl font-semibold">{isCurrent ? "Recent expenses" : `Expenses in ${formatMonth(month)}`}</h2>
        {shown.length ? (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <thead>
                <tr className="bg-subtle">
                  <th scope="col" className="th">Date</th>
                  <th scope="col" className="th">Description</th>
                  <th scope="col" className="th">Category</th>
                  <th scope="col" className="th">For</th>
                  <th scope="col" className="th">Added by</th>
                  <th scope="col" className="th">Bill</th>
                  <th scope="col" className="th text-right">Amount</th>
                  <th scope="col" className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.id} aria-current={e.id === editing?.id ? "true" : undefined} className={`border-t border-line-soft ${e.id === editing?.id ? "bg-[#f1f7ef]" : ""}`}>
                    <td className="td whitespace-nowrap text-muted">{formatDate(e.date)}</td>
                    <td className="td font-semibold">{e.description}</td>
                    <td className="td whitespace-nowrap">{SHORT_CATEGORY[e.category] ?? e.category}</td>
                    <td className="td whitespace-nowrap text-muted">{EXPENSE_SECTION_LABEL[e.section ?? "farm"]}</td>
                    <td className="td whitespace-nowrap text-muted">{names.get(e.addedBy) ?? "Former user"}</td>
                    <td className="td">
                      <BillCell expense={e} />
                    </td>
                    <td className="td text-right font-semibold whitespace-nowrap tabular-nums">{rupees(e.amount)}</td>
                    <td className="px-4 py-1 text-right">
                      {e.salaryPaymentId ? (
                        <Link href={`/salary?month=${e.date.slice(0, 7)}`} aria-label={`${e.description}: change it on Staff salary`} className="btn-secondary btn-sm whitespace-nowrap">
                          On Staff salary
                        </Link>
                      ) : (
                      <Link href={editHref(e.id)} scroll={false} aria-label={`Edit ${e.description}`} className="btn-secondary btn-sm gap-1.5 text-brand">
                        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                        Edit
                      </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 pb-6">
            <Empty>No expenses in {formatMonth(month)}.</Empty>
          </div>
        )}
      </Card>
    </>
  );
}

function Stat({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`font-display text-4xl font-semibold ${warn ? "text-warn-fg" : ""}`}>{value}</dd>
    </div>
  );
}

function BillCell({ expense }: { expense: Expense }) {
  if (!expense.bill) return <Pill tone="warn">Pending</Pill>;
  return (
    <a href={`/expenses/bill/${expense.id}`} target="_blank" rel="noopener" aria-label={`Bill for ${expense.description} (opens in a new tab)`} className="no-underline">
      <Pill tone="ok">Attached</Pill>
    </a>
  );
}

function DeleteExpense({ expense, returnTo }: { expense: Expense; returnTo: string }) {
  return (
    <details className="border-t border-line-soft pt-3 text-sm">
      <summary className="cursor-pointer text-muted hover:text-ink">Delete this expense</summary>
      <form action={deleteExpense} className="mt-3 flex flex-col gap-2 rounded-xl border border-line p-4">
        <input type="hidden" name="id" value={expense.id} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <p className="text-[13px] text-muted">
          Delete “{expense.description}” ({rupees(expense.amount)}){expense.bill ? " and its bill" : ""}? It also comes off Profit &amp; Loss.
        </p>
        <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
          Yes, delete it
        </SubmitButton>
      </form>
    </details>
  );
}
