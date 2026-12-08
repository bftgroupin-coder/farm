import { addDays, formatDate, formatMonth } from "./dates";
import { milkByDay, sum, type DayMilk } from "./farm";
import type { MilkRecord, SupplyRecord } from "./types";

/** The Milk Production screen's period switch and the numbers it shows. */

export const PERIODS = ["today", "week", "month"] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_LABEL: Record<Period, string> = { today: "Today", week: "Week", month: "Month" };

export function readPeriod(v: string): Period {
  return (PERIODS as readonly string[]).includes(v) ? (v as Period) : "week";
}

/** First and last day of the period: today, the last 7 days, or this month so far. */
export function periodRange(period: Period, today: string): { from: string; to: string; label: string } {
  if (period === "today") return { from: today, to: today, label: "Today" };
  if (period === "week") return { from: addDays(today, -6), to: today, label: "Last 7 days" };
  return { from: `${today.slice(0, 7)}-01`, to: today, label: `${formatMonth(today.slice(0, 7))} so far` };
}

export interface MilkDay extends DayMilk {
  /** Litres per buyer that day, largest first. */
  supplies: { buyer: string; litres: number; amount: number }[];
}

export interface MilkSummary {
  days: MilkDay[];
  produced: number;
  supplied: number;
  income: number;
  /** Days with a milking recorded. */
  daysRecorded: number;
}

export function milkSummary(milk: MilkRecord[], supply: SupplyRecord[], from: string, to: string): MilkSummary {
  const days: MilkDay[] = milkByDay(milk, supply, from, to).map((d) => {
    const byBuyer = new Map<string, { litres: number; amount: number }>();
    for (const s of supply) {
      if (s.date !== d.date) continue;
      const b = byBuyer.get(s.buyer) ?? { litres: 0, amount: 0 };
      b.litres += s.litres;
      b.amount += s.litres * s.rate;
      byBuyer.set(s.buyer, b);
    }
    return { ...d, supplies: [...byBuyer].map(([buyer, v]) => ({ buyer, ...v })).sort((a, b) => b.litres - a.litres) };
  });
  return {
    days,
    produced: sum(days.map((d) => d.total)),
    supplied: sum(days.map((d) => d.supplied)),
    income: sum(days.map((d) => d.income)),
    daysRecorded: days.filter((d) => d.total > 0).length,
  };
}

/** "19 Nov" for this year, "19 Nov 2025" otherwise. */
export function dayLabel(iso: string, today: string): string {
  return iso.slice(0, 4) === today.slice(0, 4) ? formatDate(iso) : formatDate(iso, { day: "numeric", month: "short", year: "numeric" });
}
