import type { NextRequest } from "next/server";
import { requireAuthority } from "@/lib/auth";
import { listMilk, listSupply } from "@/lib/data/milk";
import { getFarmSettings } from "@/lib/data/settings";
import { formatDate, todayISO } from "@/lib/dates";
import { litres } from "@/lib/format";
import { milkSummary, periodRange, readPeriod } from "@/lib/milk";
import { money, pdfResponse } from "@/lib/pdf-report";

/** The Daily records table for a period (?period=today|week|month) as a PDF. */
export async function GET(request: NextRequest) {
  await requireAuthority();
  const today = todayISO();
  const period = readPeriod(request.nextUrl.searchParams.get("period") ?? "");
  const range = periodRange(period, today);
  const [milk, supply, { farmName }] = await Promise.all([listMilk(), listSupply(), getFarmSettings()]);
  const s = milkSummary(milk, supply, range.from, range.to);
  const long = (d: string) => formatDate(d, { day: "numeric", month: "short", year: "numeric" });

  return pdfResponse(
    {
      title: "Milk production",
      subtitle: range.from === range.to ? long(range.from) : `${range.label} · ${long(range.from)} to ${long(range.to)}`,
      summary: [
        { label: "Produced", value: litres(s.produced) },
        { label: "Supplied", value: litres(s.supplied) },
        { label: "Income", value: money(s.income) },
      ],
      tables: [
        {
          columns: [
            { label: "Date", width: 11 },
            { label: "Morning (L)", width: 12, kind: "number" },
            { label: "Evening (L)", width: 12, kind: "number" },
            { label: "Total (L)", width: 11, kind: "number" },
            { label: "Supplied to", width: 24 },
            { label: "Supplied (L)", width: 13, kind: "number" },
            { label: "Amount", width: 13, kind: "money" },
          ],
          rows: s.days.map((d) => [formatDate(d.date), d.morning, d.evening, d.total, d.supplies.map((x) => x.buyer).join(", "), d.supplied, d.income]),
          total: [
            "Total",
            s.days.reduce((a, d) => a + d.morning, 0),
            s.days.reduce((a, d) => a + d.evening, 0),
            s.produced,
            "",
            s.supplied,
            s.income,
          ],
          empty: "No milk recorded in this period.",
        },
      ],
    },
    `milk-${range.from}-to-${range.to}.pdf`,
    farmName,
  );
}
