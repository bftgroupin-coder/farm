import type { NextRequest } from "next/server";
import { requireAuthority } from "@/lib/auth";
import { getFarmSettings } from "@/lib/data/settings";
import { listDays, listPayments, listStaff } from "@/lib/data/staff";
import { formatMonth, todayISO } from "@/lib/dates";
import { daysSoFar, payroll } from "@/lib/payroll";
import { money, pdfResponse } from "@/lib/pdf-report";

/** One month's payslips (?month=YYYY-MM) as a PDF: one line per staff member. */
export async function GET(request: NextRequest) {
  await requireAuthority();
  const today = todayISO();
  const asked = request.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [staff, payments, days, { farmName }] = await Promise.all([listStaff(), listPayments(), listDays(month), getFarmSettings()]);
  const rows = payroll(staff, payments, days, month, today);
  const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + pick(r), 0);
  const paid = (r: (typeof rows)[number]) => r.advance + r.salaryPaid + r.bonus;

  return pdfResponse(
    {
      title: "Payslips",
      subtitle: `${formatMonth(month)} · ${daysSoFar(month, today)} days so far`,
      landscape: true,
      summary: [
        { label: "Staff", value: String(rows.length) },
        { label: "Total paid", value: money(sum(paid)) },
        { label: "Balance to pay", value: money(sum((r) => r.balance)) },
      ],
      tables: [
        {
          columns: [
            { label: "Name", width: 13 },
            { label: "Job", width: 16 },
            { label: "Days present", width: 9, kind: "number" },
            { label: "Salary", width: 10, kind: "money" },
            { label: "Advance", width: 9, kind: "money" },
            { label: "Salary paid", width: 10, kind: "money" },
            { label: "Bonus", width: 8, kind: "money" },
            { label: "Total paid", width: 10, kind: "money" },
            { label: "Balance", width: 9, kind: "money" },
            { label: "Status", width: 8 },
          ],
          rows: rows.map((r) => [r.member.name, r.member.job ?? "", r.days, r.member.salary, r.advance, r.salaryPaid, r.bonus, paid(r), r.balance, r.status]),
          total: ["Total", "", "", sum((r) => r.member.salary), sum((r) => r.advance), sum((r) => r.salaryPaid), sum((r) => r.bonus), sum(paid), sum((r) => r.balance), ""],
          empty: "No staff this month.",
        },
      ],
    },
    `payslips-${month}.pdf`,
    farmName,
  );
}
