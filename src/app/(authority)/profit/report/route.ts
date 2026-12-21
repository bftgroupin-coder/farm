import type { NextRequest } from "next/server";
import { requireAuthority } from "@/lib/auth";
import { loadLedger } from "@/lib/data/profit";
import { getFarmSettings } from "@/lib/data/settings";
import { formatMonth, todayISO } from "@/lib/dates";
import { money, pdfResponse, type Cell } from "@/lib/pdf-report";
import { margin, monthResult, SECTION_LABEL, SECTIONS } from "@/lib/profit";

/** Profit & Loss for one month (?month=YYYY-MM) as a PDF. */
export async function GET(request: NextRequest) {
  await requireAuthority();
  const today = todayISO();
  const asked = request.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [ledger, { farmName }] = await Promise.all([loadLedger(), getFarmSettings()]);
  const r = monthResult(ledger, month, today);
  const pct = (m: number | null) => (m === null ? "–" : `${m}%`);

  const lines: Cell[][] = [];
  for (const s of SECTIONS) {
    const sec = r.sections[s];
    for (const l of sec.incomeLines) lines.push([SECTION_LABEL[s], "Income", l.name, l.amount]);
    for (const l of sec.expenseLines) lines.push([SECTION_LABEL[s], "Expense", l.name, l.amount]);
  }

  return pdfResponse(
    {
      title: "Profit & Loss",
      subtitle: formatMonth(month),
      summary: [
        { label: "Income", value: money(r.total.income) },
        { label: "Expenses", value: money(r.total.expense) },
        { label: r.total.profit < 0 ? "Loss" : "Profit", value: money(r.total.profit) },
        { label: "Margin", value: pct(margin(r.total)) },
      ],
      tables: [
        {
          heading: "By section",
          columns: [
            { label: "Section", width: 24 },
            { label: "Income", width: 19, kind: "money" },
            { label: "Expense", width: 19, kind: "money" },
            { label: "Profit", width: 19, kind: "money" },
            { label: "Margin", width: 12, kind: "number" },
          ],
          rows: SECTIONS.map((s) => {
            const sec = r.sections[s];
            return [SECTION_LABEL[s], sec.income, sec.expense, sec.profit, pct(margin(sec))];
          }),
          total: ["Total", r.total.income, r.total.expense, r.total.profit, pct(margin(r.total))],
        },
        {
          heading: "Details",
          columns: [
            { label: "Section", width: 18 },
            { label: "Type", width: 14 },
            { label: "Item", width: 48 },
            { label: "Amount", width: 20, kind: "money" },
          ],
          rows: lines,
          empty: "Nothing recorded this month.",
        },
      ],
      notes: [`Whole-farm costs are split by headcount: Milk ${Math.round(r.shares.milk * 100)}%, Cows ${Math.round(r.shares.cows * 100)}%, Goats ${Math.round(r.shares.goats * 100)}%.`],
    },
    `profit-loss-${month}.pdf`,
    farmName,
  );
}
