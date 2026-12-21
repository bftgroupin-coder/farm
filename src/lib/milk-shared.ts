import { addDays, formatDate, formatMonth } from "./dates";
import type { DayMilk } from "./farm";

/**
 * The Milk Production screen's period switch, labels and result shapes. Safe
 * to import in the browser (milk.ts, which adds up the records, is not).
 */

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

/** "19 Nov" for this year, "19 Nov 2025" otherwise. */
export function dayLabel(iso: string, today: string): string {
  return iso.slice(0, 4) === today.slice(0, 4) ? formatDate(iso) : formatDate(iso, { day: "numeric", month: "short", year: "numeric" });
}
