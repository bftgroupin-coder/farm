import type { NextRequest } from "next/server";
import { requireAuthority } from "@/lib/auth";
import { listExpenses } from "@/lib/data/expenses";
import { getFarmSettings } from "@/lib/data/settings";
import { readDb } from "@/lib/db";
import { formatDate, formatMonth, todayISO } from "@/lib/dates";
import { money, pdfResponse } from "@/lib/pdf-report";
import { EXPENSE_SECTION_LABEL } from "@/lib/types";

/** One month's expenses (?month=YYYY-MM) as a PDF. */
export async function GET(request: NextRequest) {
  await requireAuthority();
  const today = todayISO();
  const asked = request.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [all, db, { farmName }] = await Promise.all([listExpenses(), readDb(), getFarmSettings()]);
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  const shown = all.filter((e) => e.date.slice(0, 7) === month).reverse();
  const total = shown.reduce((a, e) => a + e.amount, 0);

  return pdfResponse(
    {
      title: "Expenses",
      subtitle: formatMonth(month),
      summary: [
        { label: "Total spent", value: money(total) },
        { label: "Entries", value: String(shown.length) },
        { label: "Bills pending", value: String(shown.filter((e) => !e.bill).length) },
      ],
      tables: [
        {
          columns: [
            { label: "Date", width: 9 },
            { label: "Description", width: 26 },
            { label: "Category", width: 17 },
            { label: "For", width: 13 },
            { label: "Added by", width: 13 },
            { label: "Bill", width: 11 },
            { label: "Amount", width: 13, kind: "money" },
          ],
          rows: shown.map((e) => [formatDate(e.date), e.description, e.category, EXPENSE_SECTION_LABEL[e.section ?? "farm"], names.get(e.addedBy) ?? "Former user", e.bill ? "Attached" : "Pending", e.amount]),
          total: ["Total", "", "", "", "", "", total],
          empty: "No expenses this month.",
        },
      ],
    },
    `expenses-${month}.pdf`,
    farmName,
  );
}
