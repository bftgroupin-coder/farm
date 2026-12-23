import "server-only";
import { listCows } from "@/lib/data/cows";
import { listMilk, listSupply } from "@/lib/data/milk";
import { readDb } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { milkSummary, periodRange, type Period } from "@/lib/milk";
import type { MilkDayView, MilkPeriodView } from "@/lib/queries/milk";
import { MILK_SESSIONS } from "@/lib/types";

/** One period of the Milk Production screen, as the page and /api/milk serve it. */
export async function milkPeriodView(period: Period): Promise<MilkPeriodView> {
  const [milk, supply, cows] = await Promise.all([listMilk(), listSupply(), listCows()]);
  const range = periodRange(period, todayISO());
  const buyers = new Map<string, number>();
  for (const r of [...supply].sort((a, b) => b.date.localeCompare(a.date))) if (!buyers.has(r.buyer)) buyers.set(r.buyer, r.rate);
  return {
    period,
    range,
    summary: milkSummary(milk, supply, range.from, range.to),
    milking: cows.filter((c) => c.lactation === "Milking").length,
    buyers: [...buyers].map(([name, rate]) => ({ name, rate })),
  };
}

/** Every entry saved on one day (YYYY-MM-DD), morning before evening. */
export async function milkDayView(date: string): Promise<MilkDayView> {
  const [milk, supply, db] = await Promise.all([listMilk(), listSupply(), readDb()]);
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  const by = (id: string) => names.get(id) ?? "Former user";
  return {
    date,
    milk: milk
      .filter((m) => m.date === date)
      .sort((a, b) => MILK_SESSIONS.indexOf(a.session) - MILK_SESSIONS.indexOf(b.session))
      .map((m) => ({
        id: m.id,
        session: m.session,
        litres: m.litres,
        ...(m.fat ? { fat: m.fat } : {}),
        ...(m.snf ? { snf: m.snf } : {}),
        by: by(m.recordedBy),
      })),
    supply: supply.filter((r) => r.date === date).map((r) => ({ id: r.id, buyer: r.buyer, litres: r.litres, rate: r.rate, by: by(r.recordedBy) })),
  };
}
