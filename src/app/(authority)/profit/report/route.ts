import type { NextRequest } from "next/server";
import { requireAuthority } from "@/lib/auth";
import { csv } from "@/lib/csv";
import { loadLedger } from "@/lib/data/profit";
import { formatMonth, todayISO } from "@/lib/dates";
import { margin, monthResult, SECTION_LABEL, SECTIONS } from "@/lib/profit";

/** Profit & Loss for one month (?month=YYYY-MM) as a CSV that opens in Excel or Google Sheets. */
export async function GET(request: NextRequest) {
  await requireAuthority();
  const today = todayISO();
  const asked = request.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const r = monthResult(await loadLedger(), month, today);

  const rows: (string | number)[][] = [[`Profit & Loss · ${formatMonth(month)}`], [], ["Section", "Type", "Item", "Amount (₹)"]];
  for (const s of SECTIONS) {
    const sec = r.sections[s];
    for (const l of sec.incomeLines) rows.push([SECTION_LABEL[s], "Income", l.name, l.amount]);
    for (const l of sec.expenseLines) rows.push([SECTION_LABEL[s], "Expense", l.name, l.amount]);
  }
  rows.push([], ["Section", "Income (₹)", "Expense (₹)", "Profit (₹)", "Margin (%)"]);
  for (const s of SECTIONS) {
    const sec = r.sections[s];
    rows.push([SECTION_LABEL[s], sec.income, sec.expense, sec.profit, pctText(margin(sec))]);
  }
  rows.push(["Total", r.total.income, r.total.expense, r.total.profit, pctText(margin(r.total))]);
  rows.push(
    [],
    [`Whole-farm costs split by headcount: Milk ${Math.round(r.shares.milk * 100)}%, Cows ${Math.round(r.shares.cows * 100)}%, Goats ${Math.round(r.shares.goats * 100)}%`],
  );

  return new Response(csv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="profit-loss-${month}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

function pctText(m: number | null): string | number {
  return m ?? "";
}
