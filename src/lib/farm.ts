import "server-only";
import { addDays, daysBetween } from "./dates";
import type { CalfStage, Cow, FarmData, MilkRecord, Pregnancy, SupplyRecord, Vaccination } from "./types";

export type DisplayStatus = "Healthy" | "Sick" | "Under treatment" | "Vaccine due" | "Dry" | "Heifer";

export const VACCINE_DUE_WINDOW_DAYS = 7;

/** The next upcoming (or overdue) vaccination date for a cow, if any. */
export function nextVaccineDue(cowId: string, vaccinations: Vaccination[]): Vaccination | undefined {
  // Only the latest dose of each vaccine counts toward "due".
  const latest = new Map<string, Vaccination>();
  for (const v of vaccinations) {
    if (v.cowId !== cowId) continue;
    const prev = latest.get(v.vaccine);
    if (!prev || prev.date < v.date) latest.set(v.vaccine, v);
  }
  return [...latest.values()]
    .filter((v) => v.nextDue)
    .sort((a, b) => a.nextDue!.localeCompare(b.nextDue!))[0];
}

export function cowStatus(cow: Cow, vaccinations: Vaccination[], today: string): DisplayStatus {
  if (cow.health !== "Healthy") return cow.health;
  const due = nextVaccineDue(cow.id, vaccinations);
  if (due && daysBetween(today, due.nextDue!) <= VACCINE_DUE_WINDOW_DAYS) return "Vaccine due";
  if (cow.lactation !== "Milking") return cow.lactation;
  return "Healthy";
}

/** The pregnancy the panel shows: the latest one, whatever its stage. */
export function currentPregnancy(cow: Cow): Pregnancy | undefined {
  return cow.pregnancies?.at(-1);
}

/** Pregnancy stages worth flagging in the herd list (an open calf to deal with). */
export const OPEN_CALF_STAGES: readonly CalfStage[] = ["pregnant", "born", "offered"];

export const CALF_STAGE_LABEL: Record<CalfStage | "none", string> = {
  none: "Not pregnant",
  pregnant: "Pregnant",
  born: "Calf to sell",
  offered: "Calf offered",
  sold: "Calf sold",
};

/**
 * What the cow is worth now: the price the owner set, or else what we paid
 * for her, so a price entered when adding a bought cow isn't asked for again.
 */
export function cowPrice(cow: Cow): number | undefined {
  return cow.price ?? cow.boughtPrice;
}

/** Whether this cow's calf should go back to the seller who sold us the cow. */
export function owesCalfToSeller(cow: Cow): boolean {
  return cow.source === "bought" && cow.sellBack !== false && !!cow.seller;
}

export function dueLabel(nextDue: string, today: string): string {
  const d = daysBetween(today, nextDue);
  if (d < 0) return `overdue by ${-d} day${d === -1 ? "" : "s"}`;
  if (d === 0) return "due today";
  if (d === 1) return "due tomorrow";
  return `due in ${d} days`;
}

export interface DayMilk {
  date: string;
  morning: number;
  evening: number;
  total: number;
  supplied: number;
  income: number;
  buyers: string[];
}

export function milkByDay(milk: MilkRecord[], supply: SupplyRecord[], from: string, to: string): DayMilk[] {
  const days: DayMilk[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const m = milk.filter((x) => x.date === d);
    const s = supply.filter((x) => x.date === d);
    const morning = sum(m.filter((x) => x.session === "Morning").map((x) => x.litres));
    const evening = sum(m.filter((x) => x.session === "Evening").map((x) => x.litres));
    days.push({
      date: d,
      morning,
      evening,
      total: morning + evening,
      supplied: sum(s.map((x) => x.litres)),
      income: sum(s.map((x) => x.litres * x.rate)),
      buyers: [...new Set(s.map((x) => x.buyer))],
    });
  }
  return days;
}

export function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}

export function userName(db: FarmData, id: string): string {
  return db.users.find((u) => u.id === id)?.name ?? "Former user";
}
