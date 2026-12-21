import { milkByDay, sum } from "./farm";
import type { MilkDay, MilkSummary } from "./milk-shared";
import type { MilkRecord, SupplyRecord } from "./types";

export * from "./milk-shared";

/** Adds up milk and supply records for the Milk Production screen and its report. */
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
