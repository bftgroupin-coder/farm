import type { NextRequest } from "next/server";
import { requireAuthority } from "@/lib/auth";
import { csv } from "@/lib/csv";
import { listDays, listPayments, listStaff } from "@/lib/data/staff";
import { formatMonth, todayISO } from "@/lib/dates";
import { daysSoFar, payroll } from "@/lib/payroll";

/** One month's payslips (?month=YYYY-MM) as a CSV: one line per staff member. */
export async function GET(request: NextRequest) {
  await requireAuthority();
  const today = todayISO();
  const asked = request.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [staff, payments, days] = await Promise.all([listStaff(), listPayments(), listDays(month)]);
  const rows = payroll(staff, payments, days, month, today);
  const total = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + pick(r), 0);

  const out: (string | number)[][] = [
    [`Payslips · ${formatMonth(month)}`],
    [],
    ["Name", "Job", "Days present", `Days in month so far`, "Monthly salary (₹)", "Advance (₹)", "Salary paid (₹)", "Bonus (₹)", "Total paid (₹)", "Balance to pay (₹)", "Status"],
    ...rows.map((r) => [
      r.member.name,
      r.member.job ?? "",
      r.days,
      daysSoFar(month, today),
      r.member.salary,
      r.advance,
      r.salaryPaid,
      r.bonus,
      r.advance + r.salaryPaid + r.bonus,
      r.balance,
      r.status,
    ]),
    [],
    ["Total", "", "", "", total((r) => r.member.salary), total((r) => r.advance), total((r) => r.salaryPaid), total((r) => r.bonus), total((r) => r.advance + r.salaryPaid + r.bonus), total((r) => r.balance), ""],
  ];
  return new Response(csv(out), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payslips-${month}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
