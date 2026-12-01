"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAuthority, requireUser } from "@/lib/auth";
import { mutate } from "@/lib/db";
import { nowTime, todayISO } from "@/lib/dates";
import { date, FormError, num, oneOf, text } from "@/lib/form";
import { litres } from "@/lib/format";
import { MILK_SESSIONS, type ActionState } from "@/lib/types";
import { run } from "./run";

/** Authority and staff can both record a milking. Staff entries also appear in the activity feed. */
export async function recordMilk(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  return run(async () => {
    const today = todayISO();
    // Staff can only record for today; the authority can back-fill.
    const day = user.role === "authority" ? date(fd, "date", { required: true })! : today;
    if (day > today) throw new FormError("You can't record milk for a future date.");
    const session = oneOf(fd, "session", MILK_SESSIONS);
    const amount = num(fd, "litres", { required: true, min: 0.1, max: 10000 })!;
    const fat = num(fd, "fat", { max: 15 });

    await mutate((db) => {
      db.milk.push({ id: randomUUID(), date: day, session, litres: amount, fat, recordedBy: user.id });
      if (user.role === "staff") {
        db.activity.push({
          id: randomUUID(),
          date: day,
          time: nowTime(),
          userId: user.id,
          type: "Milking",
          quantity: litres(amount),
          notes: `${session} milking${fat ? ` · fat ${fat}%` : ""}`,
          seen: false,
        });
      }
    });
    return `${session} milking of ${litres(amount)} saved.`;
  });
}

export async function recordSupply(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const day = date(fd, "date", { required: true })!;
    if (day > todayISO()) throw new FormError("You can't record supply for a future date.");
    const amount = num(fd, "litres", { required: true, min: 0.1, max: 10000 })!;
    const rate = num(fd, "rate", { required: true, min: 0, max: 1000 })!;
    const buyer = text(fd, "buyer", { required: true, max: 80 });
    await mutate((db) => {
      db.supply.push({ id: randomUUID(), date: day, buyer, litres: amount, rate, recordedBy: user.id });
    });
    return `Supply of ${litres(amount)} to ${buyer} saved.`;
  });
}

export async function deleteMilkEntry(fd: FormData) {
  await requireAuthority();
  const id = String(fd.get("id") ?? "");
  const kind = fd.get("kind");
  await mutate((db) => {
    if (kind === "supply") db.supply = db.supply.filter((s) => s.id !== id);
    else db.milk = db.milk.filter((m) => m.id !== id);
  });
  revalidatePath("/", "layout");
}
