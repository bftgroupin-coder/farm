import { queryOptions } from "@tanstack/react-query";
import type { MilkSummary, Period } from "@/lib/milk-shared";
import type { MilkSession } from "@/lib/types";
import { getJson } from "./api";

/** The Milk Production screen's query contract (server hands the first view over; the browser fetches the rest). */

/** One period's numbers and daily table, worked out on the server. */
export interface MilkPeriodView {
  period: Period;
  range: { from: string; to: string; label: string };
  summary: MilkSummary;
  /** Cows marked as milking, for the per-cow average. */
  milking: number;
  /** Past buyers, most recently supplied first, with the rate last charged. */
  buyers: { name: string; rate: number }[];
}

/** One day's saved entries, so a wrong one can be deleted and entered again. */
export interface MilkDayView {
  date: string;
  milk: { id: string; session: MilkSession; litres: number; fat?: number; snf?: number; by: string }[];
  supply: { id: string; buyer: string; litres: number; rate: number; by: string }[];
}

export const milkQueries = {
  all: ["milk"] as const,
  period: (period: Period) =>
    queryOptions({
      queryKey: ["milk", "period", period] as const,
      queryFn: () => getJson<MilkPeriodView>(`/api/milk?period=${period}`),
    }),
  day: (date: string) =>
    queryOptions({
      queryKey: ["milk", "day", date] as const,
      queryFn: () => getJson<MilkDayView>(`/api/milk/day?date=${encodeURIComponent(date)}`),
    }),
};
