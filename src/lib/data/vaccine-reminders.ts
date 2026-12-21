import "server-only";
import { listCows, listVaccinations } from "@/lib/data/cows";
import { listGoatVaccinations } from "@/lib/data/goat-vaccinations";
import { listBatches, listGoats } from "@/lib/data/goats";
import { daysBetween } from "@/lib/dates";
import type { Vaccination } from "@/lib/types";

export interface VaccineReminder {
  /** Stable per dose, so "hide until tomorrow" can notice a new one. */
  key: string;
  /** "PPR · Batch 2", "FMD · Lakshmi (C-014)". */
  label: string;
  due: string;
  /** Days from today: below 0 is overdue, 0 is today. */
  days: number;
  /** Where to record it. */
  href: string;
}

/**
 * Every vaccination still to give that has a date: goat doses planned on the
 * schedule (including each "Next dose due"), and each cow's next dose of a
 * vaccine (from its latest dose's "next due"). Overdue first, then by date.
 */
export async function vaccineReminders(today: string): Promise<VaccineReminder[]> {
  const [goatDoses, batches, goats, cows, cowDoses] = await Promise.all([listGoatVaccinations(), listBatches(), listGoats(), listCows(), listVaccinations()]);
  const reminders: VaccineReminder[] = [];

  for (const v of goatDoses) {
    if (v.given || !v.due) continue;
    const batch = batches.find((b) => b.id === v.batchId);
    // A batch that is gone, or sold out, needs no more doses.
    if (!batch || !goats.some((g) => g.batchId === batch.id && !g.sale)) continue;
    reminders.push({ key: `goat:${v.id}`, label: `${v.vaccine} · ${batch.name}`, due: v.due, days: daysBetween(today, v.due), href: `/goats/vaccination/${v.id}/done` });
  }

  // Only the latest dose of each vaccine for a cow says when the next is due.
  const latest = new Map<string, Vaccination>();
  for (const v of cowDoses) {
    const k = `${v.cowId}|${v.vaccine}`;
    const prev = latest.get(k);
    if (!prev || prev.date < v.date) latest.set(k, v);
  }
  for (const v of latest.values()) {
    if (!v.nextDue) continue;
    const cow = cows.find((c) => c.id === v.cowId);
    if (!cow) continue;
    reminders.push({ key: `cow:${v.id}`, label: `${v.vaccine} · ${cow.name} (${cow.tag})`, due: v.nextDue, days: daysBetween(today, v.nextDue), href: `/cows/${cow.id}?add=vaccine` });
  }

  return reminders.sort((a, b) => a.due.localeCompare(b.due) || a.label.localeCompare(b.label));
}
