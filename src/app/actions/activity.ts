"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAuthority, requireUser } from "@/lib/auth";
import { mutate } from "@/lib/db";
import { nowTime, todayISO } from "@/lib/dates";
import { oneOf, optionalText, text } from "@/lib/form";
import { ACTIVITY_TYPES, type ActionState } from "@/lib/types";
import { run } from "./run";

/** Tick or un-tick one of today's routine tasks. */
export async function toggleTask(fd: FormData) {
  const user = await requireUser();
  const routineId = String(fd.get("routineId") ?? "");
  const today = todayISO();
  await mutate((db) => {
    if (!db.routines.some((r) => r.id === routineId)) return;
    const i = db.taskDone.findIndex((t) => t.date === today && t.routineId === routineId);
    if (i >= 0) db.taskDone.splice(i, 1);
    else db.taskDone.push({ date: today, routineId, userId: user.id, at: new Date().toISOString() });
  });
  revalidatePath("/", "layout");
}

export async function logActivity(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  return run(async () => {
    const entry = {
      id: randomUUID(),
      date: todayISO(),
      time: nowTime(),
      userId: user.id,
      type: oneOf(fd, "type", ACTIVITY_TYPES),
      cowTag: optionalText(fd, "cowTag", 20)?.toUpperCase(),
      quantity: optionalText(fd, "quantity", 40),
      notes: optionalText(fd, "notes", 500),
      seen: user.role === "authority",
    };
    await mutate((db) => {
      db.activity.push(entry);
    });
    return "Update submitted.";
  });
}

export async function markAllSeen() {
  await requireAuthority();
  await mutate((db) => {
    for (const a of db.activity) a.seen = true;
  });
  revalidatePath("/", "layout");
}

export async function addRoutine(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const routine = { id: randomUUID(), title: text(fd, "title", { required: true, max: 80 }), note: optionalText(fd, "note", 120) };
    await mutate((db) => {
      db.routines.push(routine);
    });
    return `"${routine.title}" added to the daily checklist.`;
  });
}

export async function removeRoutine(fd: FormData) {
  await requireAuthority();
  const id = String(fd.get("id") ?? "");
  await mutate((db) => {
    db.routines = db.routines.filter((r) => r.id !== id);
  });
  revalidatePath("/", "layout");
}
