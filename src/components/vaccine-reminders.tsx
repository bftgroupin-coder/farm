import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { vaccineReminders } from "@/lib/data/vaccine-reminders";
import { todayISO } from "@/lib/dates";
import { ReminderBar } from "./reminder-bar";

/**
 * The vaccination reminder card (bottom corner of every owner page), on the
 * day a dose is due and after, until it is given. Doses still to come are only
 * in the bell's list. Wrap it in Suspense: it reads the request and today's date.
 */
export async function VaccineReminders() {
  await connection();
  const user = await getCurrentUser();
  if (user?.role !== "authority") return null;
  const today = todayISO();
  const reminders = (await vaccineReminders(today)).filter((r) => r.days <= 0);
  return reminders.length ? <ReminderBar today={today} reminders={reminders} /> : null;
}
