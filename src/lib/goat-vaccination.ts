import { addDays } from "./dates";
import type { Goat, GoatVaccination } from "./types";

/** Shared by the Goat vaccination page and its server actions. */

export const VACCINE_STATUSES = ["overdue", "due", "upcoming", "done"] as const;
export type VaccineStatus = (typeof VACCINE_STATUSES)[number];
export const VACCINE_STATUS_LABEL: Record<VaccineStatus, string> = {
  overdue: "Overdue",
  due: "Due this week",
  upcoming: "Upcoming",
  done: "Done",
};

/** A planned dose is "due this week" up to this many days ahead. */
export const DUE_WINDOW_DAYS = 7;

export function vaccineStatus(v: GoatVaccination, today: string): VaccineStatus {
  if (v.given) return "done";
  if (v.due! < today) return "overdue";
  return v.due! <= addDays(today, DUE_WINDOW_DAYS) ? "due" : "upcoming";
}

/** The date a row is shown and sorted by: when it was given, else when it is due. */
export function vaccineDate(v: GoatVaccination): string {
  return v.given?.date ?? v.due!;
}

/** Was this goat on the farm that day? A goat sold that day still counts (it may have been dosed first). */
export function onFarmOn(goat: Pick<Goat, "purchaseDate" | "sale">, day: string): boolean {
  return goat.purchaseDate <= day && (!goat.sale || goat.sale.date >= day);
}

/**
 * Which goats got the dose and which didn't, by tag. A given dose: those
 * ticked, and those in the batch that day left out. A planned dose: every goat
 * of the batch still on the farm, to do. Goats deleted since are left out.
 */
export function goatLists(v: GoatVaccination, goats: Goat[]): { vaccinated: string[]; notVaccinated: string[] } {
  const inBatch = goats.filter((g) => g.batchId === v.batchId);
  if (!v.given) return { vaccinated: [], notVaccinated: inBatch.filter((g) => !g.sale).map((g) => g.tag) };
  const given = new Set(v.given.goatIds);
  return {
    vaccinated: inBatch.filter((g) => given.has(g.id)).map((g) => g.tag),
    notVaccinated: inBatch.filter((g) => !given.has(g.id) && onFarmOn(g, v.given!.date)).map((g) => g.tag),
  };
}
