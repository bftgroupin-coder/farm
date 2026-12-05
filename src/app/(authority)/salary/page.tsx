import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { deleteSalaryPayment, payBalance } from "@/app/actions/salary";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { MonthPicker } from "@/components/month-picker";
import { DaysCell, PaymentForm, StaffForm } from "@/components/salary-forms";
import { Avatar, Card, Empty, Kpi, PageSkeleton, Pill, type PillTone } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { listDays, listPayments, listStaff } from "@/lib/data/staff";
import { formatDate, formatMonth, todayISO } from "@/lib/dates";
import { sum } from "@/lib/farm";
import { initials, rupees } from "@/lib/format";
import { daysSoFar, lastDayOf, payroll, type PayRow } from "@/lib/payroll";
import { monthsEnding } from "@/lib/profit";
import type { PaymentType } from "@/lib/types";

export const metadata: Metadata = { title: "Staff salary" };

const PICKER_MONTHS = 12;
const HISTORY = 10;

const STATUS_TONE: Record<PayRow["status"], PillTone> = { Paid: "ok", "Part paid": "warn", "Not paid": "neutral" };
const TYPE_TONE: Record<PaymentType, PillTone> = { Salary: "ok", Advance: "warn", Bonus: "info" };

export default function SalaryPage({ searchParams }: PageProps<"/salary">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <Salary searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Salary({ searchParams }: { searchParams: PageProps<"/salary">["searchParams"] }) {
  await requireAuthority();
  // Days so far and "due" depend on today's date.
  await connection();
  const [staff, payments, params] = await Promise.all([listStaff(), listPayments(), searchParams]);
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const pickable = monthsEnding(today.slice(0, 7), PICKER_MONTHS).reverse();
  const month = pickable.includes(one(params.month)) ? one(params.month) : pickable[0]!;
  const isCurrent = month === pickable[0];
  const payDay = lastDayOf(month);
  const listHref = isCurrent ? "/salary" : `/salary?month=${month}`;
  const withParam = (k: string, v: string) => `${listHref}${isCurrent ? "?" : "&"}${k}=${v}`;

  const rows = payroll(staff, payments, await listDays(month), month, today);
  const maxDays = daysSoFar(month, today);
  const editingId = one(params.staff);
  const editing = editingId === "new" ? "new" : staff.find((s) => s.id === editingId);

  const payrollTotal = sum(rows.map((r) => r.member.salary));
  const advances = sum(rows.map((r) => r.advance));
  const salaryPaid = sum(rows.map((r) => r.salaryPaid));
  const balance = sum(rows.map((r) => r.balance));
  const fullyPaid = rows.filter((r) => r.status === "Paid").length;

  const names = new Map(staff.map((s) => [s.id, s.name]));
  const history = payments.filter((p) => p.date <= payDay).slice(0, HISTORY);
  const payees = rows.filter((r) => r.member.active).map((r) => ({ id: r.member.id, name: r.member.name, balance: r.balance }));

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">
            {formatMonth(month)} · pay day {formatDate(payDay)}
          </span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Staff salary</h1>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <MonthPicker action="/salary" month={month} months={pickable.map((m) => ({ value: m, label: formatMonth(m) }))} />
          <a href={`/salary/report?month=${month}`} download className="btn-secondary">
            Download payslips
          </a>
          <Link href={withParam("staff", "new")} scroll={false} className="btn-primary">
            Add staff
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
        <Kpi label="Monthly payroll" value={rupees(payrollTotal)} sub={`${rows.length} staff`} />
        <Kpi label="Advances given" value={rupees(advances)} sub="Cut from this month's salary" tone={advances > 0 ? "warn" : undefined} />
        <Kpi label="Salary paid" value={rupees(salaryPaid)} sub={`${fullyPaid} of ${rows.length} staff fully paid`} />
        <Kpi label="Balance to pay" value={rupees(balance)} sub={balance > 0 ? `Due on ${formatDate(payDay)}` : "Everyone is paid"} />
      </div>

      {editing ? (
        <div className="card border-2 border-brand p-6 shadow-[0_0_0_4px_var(--color-ok-bg)]">
          <StaffForm key={editingId} member={editing === "new" ? undefined : editing} returnTo={listHref} />
        </div>
      ) : null}

      <Card aria-label="This month's pay" className="overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-5">
          <h2 className="text-xl font-semibold">{isCurrent ? "This month" : formatMonth(month)}</h2>
          <p className="text-[13px] text-muted">Balance = salary − advances and salary paid this month</p>
        </div>
        {rows.length ? (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <thead>
                <tr className="bg-subtle">
                  <th scope="col" className="th">Staff</th>
                  <th scope="col" className="th">Days present</th>
                  <th scope="col" className="th text-right">Monthly salary</th>
                  <th scope="col" className="th text-right">Advance taken</th>
                  <th scope="col" className="th text-right">Balance to pay</th>
                  <th scope="col" className="th">Status</th>
                  <th scope="col" className="th text-right">Pay</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.member.id} className="border-t border-line-soft">
                    <th scope="row" className="td text-left font-normal">
                      <div className="flex items-center gap-3">
                        <Avatar text={initials(r.member.name)} />
                        <div className="flex min-w-0 flex-col">
                          <span className="font-semibold">
                            {r.member.name}
                            {!r.member.active ? <span className="ml-1.5 text-xs font-normal text-muted">(left)</span> : null}
                          </span>
                          {r.member.job ? <span className="text-[13px] text-muted">{r.member.job}</span> : null}
                        </div>
                        <Link href={withParam("staff", r.member.id)} scroll={false} aria-label={`Edit ${r.member.name}`} className="ml-auto text-[13px]">
                          Edit
                        </Link>
                      </div>
                    </th>
                    <td className="px-2 py-1">
                      <DaysCell staffId={r.member.id} name={r.member.name} month={month} days={Math.min(r.days, maxDays)} max={maxDays} entered={r.daysEntered} />
                    </td>
                    <td className="td text-right tabular-nums">{rupees(r.member.salary)}</td>
                    <td className={`td text-right tabular-nums ${r.advance ? "text-warn-fg" : "text-muted"}`}>{r.advance ? rupees(r.advance) : "—"}</td>
                    <td className="td text-right font-semibold tabular-nums">{rupees(r.balance)}</td>
                    <td className="td">
                      <Pill tone={STATUS_TONE[r.status]}>{r.status}</Pill>
                    </td>
                    <td className="px-4 py-1 text-right">
                      {r.balance > 0 && r.member.active ? (
                        <ActionForm action={payBalance} aria-label={`Pay ${r.member.name}`} className="flex flex-col items-end gap-1">
                          <input type="hidden" name="staffId" value={r.member.id} />
                          <input type="hidden" name="month" value={month} />
                          <SubmitButton className="btn-primary btn-sm whitespace-nowrap" pendingText="Paying…">
                            Pay {rupees(r.balance)}
                          </SubmitButton>
                        </ActionForm>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 pb-6">
            <Empty>No staff on the payroll yet. Use “Add staff” to add someone.</Empty>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-start gap-5">
        <Card aria-label="Payment history" className="min-w-0 flex-[2_1_560px] overflow-hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-5">
            <h2 className="text-xl font-semibold">Payment history</h2>
            <Link href={isCurrent ? "/expenses" : `/expenses?month=${month}`} className="text-sm">
              Shown in Expenses as Staff wages
            </Link>
          </div>
          {history.length ? (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="bg-subtle">
                    <th scope="col" className="th">Date</th>
                    <th scope="col" className="th">Staff</th>
                    <th scope="col" className="th">Type</th>
                    <th scope="col" className="th">Paid by</th>
                    <th scope="col" className="th">Note</th>
                    <th scope="col" className="th text-right">Amount</th>
                    <th scope="col" className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((p) => (
                    <tr key={p.id} className="border-t border-line-soft">
                      <td className="td whitespace-nowrap text-muted">{formatDate(p.date)}</td>
                      <td className="td font-semibold whitespace-nowrap">{names.get(p.staffId) ?? "Former staff"}</td>
                      <td className="td">
                        <Pill tone={TYPE_TONE[p.type]}>{p.type}</Pill>
                      </td>
                      <td className="td whitespace-nowrap text-muted">{p.mode}</td>
                      <td className="td text-muted">{p.note ?? ""}</td>
                      <td className="td text-right font-semibold whitespace-nowrap tabular-nums">{rupees(p.amount)}</td>
                      <td className="px-4 py-1 text-right">
                        <form action={deleteSalaryPayment}>
                          <input type="hidden" name="id" value={p.id} />
                          <SubmitButton className="btn-secondary btn-sm" pendingText="Undoing…">
                            <span aria-hidden="true">Undo</span>
                            <span className="sr-only">
                              Undo {p.type.toLowerCase()} of {rupees(p.amount)} to {names.get(p.staffId) ?? "former staff"} on {formatDate(p.date)}
                            </span>
                          </SubmitButton>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-6 pb-6">
              <Empty>No payments up to {formatMonth(month)}.</Empty>
            </div>
          )}
        </Card>

        <Card aria-label="Record payment" className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-6">
          <h2 className="text-xl font-semibold">Record payment</h2>
          <PaymentForm key={month} staff={payees} date={isCurrent ? today : payDay} today={today} />
        </Card>
      </div>
    </>
  );
}
