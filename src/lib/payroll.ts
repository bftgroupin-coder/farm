import { addDays, daysBetween } from "./dates";
import type { SalaryPayment, StaffDays, StaffMember } from "./types";

/**
 * A month's pay for each staff member. Salary is a fixed monthly amount;
 * advances taken that month come off it, and so does salary already paid.
 * Bonuses are extra and don't change the balance. Days present are what the
 * owner entered, or every day of the month so far if they haven't.
 */

export interface PayRow {
  member: StaffMember;
  advance: number;
  salaryPaid: number;
  bonus: number;
  /** What is still owed this month (never below zero). */
  balance: number;
  status: "Paid" | "Part paid" | "Not paid";
  days: number;
  /** True when `days` is the owner's entry, false when it's the default. */
  daysEntered: boolean;
}

/** "2026-11" → "2026-11-30" */
export function lastDayOf(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return addDays(next, -1);
}

/** Days of the month up to today (the whole month once it's over). */
export function daysSoFar(month: string, today: string): number {
  const end = lastDayOf(month);
  const until = today < end ? today : end;
  return Math.max(0, daysBetween(`${month}-01`, until) + 1);
}

export function inMonth(p: { date: string }, month: string): boolean {
  return p.date.slice(0, 7) === month;
}

/** What `member` is still owed in `month`, from the payments recorded so far. */
export function balanceFor(member: StaffMember, payments: SalaryPayment[], month: string): number {
  const mine = payments.filter((p) => p.staffId === member.id && inMonth(p, month));
  const taken = mine.filter((p) => p.type !== "Bonus").reduce((a, p) => a + p.amount, 0);
  return Math.max(0, member.salary - taken);
}

export function payroll(staff: StaffMember[], payments: SalaryPayment[], days: StaffDays[], month: string, today: string): PayRow[] {
  const soFar = daysSoFar(month, today);
  const end = lastDayOf(month);
  return staff
    // Current staff from the month they were added; anyone paid that month, whatever their status.
    .filter((m) => (m.active && m.createdAt.slice(0, 10) <= end) || payments.some((p) => p.staffId === m.id && inMonth(p, month)))
    .map((member) => {
      const mine = payments.filter((p) => p.staffId === member.id && inMonth(p, month));
      const total = (t: SalaryPayment["type"]) => mine.filter((p) => p.type === t).reduce((a, p) => a + p.amount, 0);
      const advance = total("Advance");
      const salaryPaid = total("Salary");
      const balance = Math.max(0, member.salary - advance - salaryPaid);
      const entered = days.find((d) => d.staffId === member.id && d.month === month);
      return {
        member,
        advance,
        salaryPaid,
        bonus: total("Bonus"),
        balance,
        status: balance === 0 ? "Paid" : advance + salaryPaid > 0 ? "Part paid" : "Not paid",
        days: entered?.days ?? soFar,
        daysEntered: !!entered,
      };
    });
}
