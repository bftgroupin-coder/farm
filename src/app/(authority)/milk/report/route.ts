import type { NextRequest } from "next/server";
import { requireAuthority } from "@/lib/auth";
import { csv } from "@/lib/csv";
import { listMilk, listSupply } from "@/lib/data/milk";
import { todayISO } from "@/lib/dates";
import { milkSummary, periodRange, readPeriod } from "@/lib/milk";

/** The Daily records table for a period (?period=today|week|month) as a CSV for Excel or Google Sheets. */
export async function GET(request: NextRequest) {
  await requireAuthority();
  const today = todayISO();
  const period = readPeriod(request.nextUrl.searchParams.get("period") ?? "");
  const range = periodRange(period, today);
  const [milk, supply] = await Promise.all([listMilk(), listSupply()]);
  const s = milkSummary(milk, supply, range.from, range.to);
  const round = (n: number) => Math.round(n * 100) / 100;

  const rows: (string | number)[][] = [
    [`Milk production · ${range.label} (${range.from} to ${range.to})`],
    [],
    ["Date", "Morning (L)", "Evening (L)", "Total (L)", "Supplied to", "Supplied (L)", "Amount (₹)"],
    ...s.days.map((d) => [d.date, round(d.morning), round(d.evening), round(d.total), d.supplies.map((x) => x.buyer).join("; "), round(d.supplied), round(d.income)]),
    [],
    ["Total", round(s.days.reduce((a, d) => a + d.morning, 0)), round(s.days.reduce((a, d) => a + d.evening, 0)), round(s.produced), "", round(s.supplied), round(s.income)],
  ];
  return new Response(csv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="milk-${range.from}-to-${range.to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
