"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthority } from "@/lib/auth";
import { mutate } from "@/lib/db";
import { date, FormError, num, oneOf, optionalText, text } from "@/lib/form";
import { HEALTH_STATUSES, LACTATION_STATES, type ActionState } from "@/lib/types";
import { run } from "./run";

export async function addCow(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  let newId = "";
  const result = await run(async () => {
    const tag = text(fd, "tag", { required: true, max: 20 }).toUpperCase();
    const cow = {
      id: randomUUID(),
      tag,
      name: text(fd, "name", { required: true, max: 60 }),
      breed: text(fd, "breed", { max: 60 }) || "Unknown",
      birthDate: date(fd, "birthDate"),
      shed: text(fd, "shed", { max: 40 }) || "—",
      health: oneOf(fd, "health", HEALTH_STATUSES),
      lactation: oneOf(fd, "lactation", LACTATION_STATES),
      avgMilk: num(fd, "avgMilk", { max: 100 }),
      lastCalving: date(fd, "lastCalving"),
      notes: optionalText(fd, "notes"),
      createdAt: new Date().toISOString(),
    };
    await mutate((db) => {
      if (db.cows.some((c) => c.tag.toLowerCase() === tag.toLowerCase())) {
        throw new FormError(`A cow with tag ${tag} already exists.`);
      }
      db.cows.push(cow);
    });
    newId = cow.id;
    return `${cow.name} (${cow.tag}) added.`;
  });
  if (result.ok) redirect(`/cows?cow=${newId}`);
  return result;
}

export async function updateCow(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const id = text(fd, "cowId", { required: true });
    const health = oneOf(fd, "health", HEALTH_STATUSES);
    const lactation = oneOf(fd, "lactation", LACTATION_STATES);
    const avgMilk = num(fd, "avgMilk", { max: 100 });
    const shed = text(fd, "shed", { max: 40 });
    const lastCalving = date(fd, "lastCalving");
    const notes = optionalText(fd, "notes");
    await mutate((db) => {
      const cow = db.cows.find((c) => c.id === id);
      if (!cow) throw new FormError("That cow no longer exists.");
      Object.assign(cow, { health, lactation, avgMilk, shed: shed || cow.shed, lastCalving, notes });
    });
    return "Cow details updated.";
  });
}

export async function removeCow(fd: FormData) {
  await requireAuthority();
  const id = String(fd.get("cowId") ?? "");
  await mutate((db) => {
    db.cows = db.cows.filter((c) => c.id !== id);
    db.health = db.health.filter((h) => h.cowId !== id);
    db.vaccinations = db.vaccinations.filter((v) => v.cowId !== id);
  });
  revalidatePath("/", "layout");
  redirect("/cows");
}

export async function addHealthRecord(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const cowId = text(fd, "cowId", { required: true });
    const record = {
      id: randomUUID(),
      cowId,
      date: date(fd, "date", { required: true })!,
      title: text(fd, "title", { required: true, max: 120 }),
      details: optionalText(fd, "details"),
      createdBy: user.id,
    };
    await mutate((db) => {
      if (!db.cows.some((c) => c.id === cowId)) throw new FormError("That cow no longer exists.");
      db.health.push(record);
    });
    return "Health record added.";
  });
}

export async function addVaccination(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const cowId = text(fd, "cowId", { required: true });
    const given = date(fd, "date", { required: true })!;
    const nextDue = date(fd, "nextDue");
    if (nextDue && nextDue <= given) throw new FormError("Next due date must be after the date given.");
    const record = {
      id: randomUUID(),
      cowId,
      date: given,
      vaccine: text(fd, "vaccine", { required: true, max: 80 }),
      nextDue,
      createdBy: user.id,
    };
    await mutate((db) => {
      if (!db.cows.some((c) => c.id === cowId)) throw new FormError("That cow no longer exists.");
      db.vaccinations.push(record);
    });
    return "Vaccination logged.";
  });
}
