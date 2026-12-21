"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { deleteExpense } from "@/app/actions/expenses";
import { formatDate, formatMonth } from "@/lib/dates";
import { rupees } from "@/lib/format";
import { expenseQueries, type ExpenseMonth, type ExpenseRow } from "@/lib/queries/expenses";
import { EXPENSE_SECTION_LABEL } from "@/lib/types";
import { SubmitButton } from "./action-form";
import { ExpenseForm } from "./expense-form";
import { MonthPicker } from "./month-picker";
import { ClickableRow } from "./row-link";
import { pushUrl } from "./shallow-link";
import { Card, Empty, EyeIcon, Pill, RowAction, RowActions } from "./ui";
import { ShareReport } from "./share-report";

/** Short names for the table, where the full category would wrap. */
const SHORT_CATEGORY: Record<string, string> = {
  "Veterinary & medicine": "Veterinary",
  "Repairs & maintenance": "Repairs",
  "Electricity & water": "Utilities",
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * The Expenses screen. The server hands over the first month; switching
 * month or opening an expense only changes the URL (?month=, ?edit=) and draws
 * from TanStack Query's cache, fetching a month the first time it is needed.
 */
export function ExpensesView({
  today,
  months,
  categories,
  userName,
  editFallback,
}: {
  today: string;
  /** Pickable months, newest first. */
  months: string[];
  categories: string[];
  userName: string;
  /** An expense opened by link from another month (it isn't in the month shown). */
  editFallback?: ExpenseRow;
}) {
  const params = useSearchParams();
  const queryClient = useQueryClient();

  const current = months[0]!;
  const asked = params.get("month") ?? "";
  const month = months.includes(asked) ? asked : current;
  const isCurrent = month === current;
  const listHref = (m: string) => (m === current ? "/expenses" : `/expenses?month=${m}`);
  const here = listHref(month);
  const editHref = (id: string) => `${here}${isCurrent ? "?" : "&"}edit=${id}`;

  const query = useQuery({ ...expenseQueries.month(month), placeholderData: keepPreviousData });
  const loading = query.isPlaceholderData || (query.isPending && !query.data);
  const shown: ExpenseRow[] = query.data && !query.isPlaceholderData ? query.data.rows : (query.data?.rows ?? []);

  // Last month is the next one people look at: have it ready.
  useEffect(() => {
    const i = months.indexOf(month);
    if (i >= 0 && i + 1 < months.length) void queryClient.prefetchQuery(expenseQueries.month(months[i + 1]!));
  }, [month, months, queryClient]);

  const editId = params.get("edit");
  const editing = editId ? (shown.find((e) => e.id === editId) ?? (editFallback?.id === editId ? editFallback : undefined)) : undefined;
  const editable = editing && !editing.salaryPaymentId && !editing.id.startsWith("optimistic-") ? editing : undefined;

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
          <MonthPicker action="/expenses" month={month} months={months.map((m) => ({ value: m, label: formatMonth(m) }))} onPick={(m) => pushUrl(listHref(m))} />
          <a href={`/expenses/report?month=${month}`} download className="btn-secondary">
            Download report
          </a>
          <ShareReport href={`/expenses/report?month=${month}`} title={`Expenses – ${formatMonth(month)}`} />
        </div>
      </header>

      <div className="flex flex-wrap items-stretch gap-5">
        <Card className={`flex min-w-0 flex-[2_1_460px] flex-col gap-5 p-6 transition-opacity ${loading ? "opacity-60" : ""}`} aria-label="Spending summary">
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
                        <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : loading ? null : (
              <p className="text-sm text-muted">Nothing spent in {formatMonth(month)} yet.</p>
            )}
          </section>
        </Card>

        <div
          className={`card flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-6 ${editable ? "border-2 border-brand shadow-[0_0_0_4px_var(--color-ok-bg)]" : ""}`}
        >
          <ExpenseForm key={editable?.id ?? "new"} expense={editable} categories={categories} today={today} returnTo={here} userName={userName} />
          {editable ? <DeleteExpense expense={editable} returnTo={here} /> : null}
        </div>
      </div>

      <Card aria-label="Expenses this month" className="overflow-hidden">
        <h2 className="flex items-center gap-3 px-6 py-5 text-xl font-semibold">
          {isCurrent ? "Recent expenses" : `Expenses in ${formatMonth(month)}`}
          {query.isFetching ? (
            <span role="status" className="text-xs font-normal text-muted">
              Updating…
            </span>
          ) : null}
        </h2>
        {query.isError && !query.data ? (
          <div className="px-6 pb-6">
            <p className="flex flex-wrap items-center gap-3 rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad-fg">
              Couldn’t load {formatMonth(month)}.
              <button type="button" className="btn-secondary btn-sm" onClick={() => void query.refetch()}>
                Try again
              </button>
            </p>
          </div>
        ) : shown.length ? (
          <div className={`relative overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`} aria-busy={loading || undefined}>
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
                  <ExpenseTableRow key={e.id} expense={e} selected={e.id === editable?.id} editHref={editHref(e.id)} />
                ))}
              </tbody>
            </table>
          </div>
        ) : loading ? (
          <div className="px-6 pb-6">
            <p className="text-sm text-muted">Loading {formatMonth(month)}…</p>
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

function ExpenseTableRow({ expense: e, selected, editHref }: { expense: ExpenseRow; selected: boolean; editHref: string }) {
  const saving = e.id.startsWith("optimistic-");
  const salaryHref = `/salary?month=${e.date.slice(0, 7)}`;
  const cells = (
    <>
      <td className="td whitespace-nowrap text-muted">{formatDate(e.date)}</td>
      <td className="td font-semibold">{e.description}</td>
      <td className="td whitespace-nowrap">{SHORT_CATEGORY[e.category] ?? e.category}</td>
      <td className="td whitespace-nowrap text-muted">{EXPENSE_SECTION_LABEL[e.section ?? "farm"]}</td>
      <td className="td whitespace-nowrap text-muted">{e.addedByName}</td>
      <td className="td">{saving ? <Pill tone="neutral">Saving…</Pill> : <BillCell expense={e} />}</td>
      <td className="td text-right font-semibold whitespace-nowrap tabular-nums">{rupees(e.amount)}</td>
      <td className="px-4 py-1 text-right">
        {saving ? null : e.salaryPaymentId ? (
          <Link href={salaryHref} aria-label={`${e.description}: change it on Staff salary`} className="btn-secondary btn-sm whitespace-nowrap">
            On Staff salary
          </Link>
        ) : (
          <RowActions>
            {e.bill ? <BillView expense={e} /> : null}
            <RowAction kind="edit" href={editHref} label={`Edit ${e.description}`} shallow />
          </RowActions>
        )}
      </td>
    </>
  );
  const className = `border-t border-line-soft ${selected ? "bg-[#f1f7ef]" : ""}`;
  if (saving) return <tr className={`${className} opacity-70`}>{cells}</tr>;
  return e.salaryPaymentId ? (
    <ClickableRow href={salaryHref} className={className}>
      {cells}
    </ClickableRow>
  ) : (
    <ClickableRow href={editHref} shallow selected={selected} className={className}>
      {cells}
    </ClickableRow>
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

function BillCell({ expense }: { expense: ExpenseRow }) {
  if (!expense.bill) return <Pill tone="warn">Pending</Pill>;
  return (
    <a href={`/expenses/bill/${expense.id}`} target="_blank" rel="noopener" aria-label={`Bill for ${expense.description} (opens in a new tab)`} className="no-underline">
      <Pill tone="ok">Attached</Pill>
    </a>
  );
}

/** Opens the bill photo or PDF in a new tab. */
function BillView({ expense }: { expense: ExpenseRow }) {
  return (
    <a
      href={`/expenses/bill/${expense.id}`}
      target="_blank"
      rel="noopener"
      aria-label={`View bill for ${expense.description} (opens in a new tab)`}
      className="btn-secondary btn-sm gap-1.5 whitespace-nowrap text-brand no-underline"
    >
      <EyeIcon />
      View
    </a>
  );
}

function DeleteExpense({ expense, returnTo }: { expense: ExpenseRow; returnTo: string }) {
  const queryClient = useQueryClient();
  return (
    <details className="border-t border-line-soft pt-3 text-sm">
      <summary className="cursor-pointer text-muted hover:text-ink">Delete this expense</summary>
      <form
        action={deleteExpense}
        // Off the list at once; the server's redirect then brings the real list.
        onSubmit={() => {
          queryClient.setQueriesData<ExpenseMonth>({ queryKey: expenseQueries.all }, (data) => data && { ...data, rows: data.rows.filter((e) => e.id !== expense.id) });
        }}
        className="mt-3 flex flex-col gap-2 rounded-xl border border-line p-4"
      >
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
