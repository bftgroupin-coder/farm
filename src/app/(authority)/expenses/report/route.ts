import type { NextRequest } from "next/server";
import { requireAuthority } from "@/lib/auth";
import { listExpenses } from "@/lib/data/expenses";
import { readDb } from "@/lib/db";
import { formatMonth, todayISO } from "@/lib/dates";
import { csv } from "@/lib/csv";
import { EXPENSE_SECTION_LABEL } from "@/lib/types";

/** One month's expenses (?month=YYYY-MM) as a CSV for Excel or Google Sheets. */
export async function GET(request: NextRequest) {
  await requireAuthority();
  const today = todayISO();
  const asked = request.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [all, db] = await Promise.all([listExpenses(), readDb()]);
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  const shown = all.filter((e) => e.date.slice(0, 7) === month).reverse();

  const rows: (string | number)[][] = [
    [`Expenses · ${formatMonth(month)}`],
    [],
    ["Date", "Description", "Category", "For", "Added by", "Bill", "Amount (₹)"],
    ...shown.map((e) => [e.date, e.description, e.category, EXPENSE_SECTION_LABEL[e.section ?? "farm"], names.get(e.addedBy) ?? "Former user", e.bill ? "Attached" : "Pending", e.amount]),
    [],
    ["Total", "", "", "", "", "", shown.reduce((a, e) => a + e.amount, 0)],
  ];
  return new Response(csv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="expenses-${month}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
