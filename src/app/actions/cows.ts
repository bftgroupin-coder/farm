"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthority } from "@/lib/auth";
import * as cows from "@/lib/data/cows";
import { date, FormError, num, oneOf, optionalText, text } from "@/lib/form";
import { HEALTH_STATUSES, LACTATION_STATES, type ActionState, type Cow } from "@/lib/types";
import { run } from "./run";

export async function addCow(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  let newId = "";
  const result = await run(async () => {
    const cow: Cow = {
      id: randomUUID(),
      tag: text(fd, "tag", { required: true, max: 20 }).toUpperCase(),
      name: text(fd, "name", { required: true, max: 60 }),
      breed: text(fd, "breed", { max: 60 }) || "Unknown",
      birthDate: date(fd, "birthDate"),
      shed: text(fd, "shed", { max: 40 }) || "—",
      health: oneOf(fd, "health", HEALTH_STATUSES),
      lactation: oneOf(fd, "lactation", LACTATION_STATES),
      avgMilk: num(fd, "avgMilk", { max: 100 }),
      lastCalving: date(fd, "lastCalving"),
      price: num(fd, "price", { max: 1e8 }),
      notes: optionalText(fd, "notes"),
      createdAt: new Date().toISOString(),
    };
    // Leave optional fields out instead of storing them as null.
    for (const key of Object.keys(cow) as (keyof Cow)[]) if (cow[key] === undefined) delete cow[key];
    await cows.createCow(cow);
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
    const shed = text(fd, "shed", { max: 40 });
    await cows.updateCow(id, {
      health: oneOf(fd, "health", HEALTH_STATUSES),
      lactation: oneOf(fd, "lactation", LACTATION_STATES),
      shed: shed || "—",
      avgMilk: num(fd, "avgMilk", { max: 100 }),
      lastCalving: date(fd, "lastCalving"),
      notes: optionalText(fd, "notes"),
    });
    return "Cow details updated.";
  });
}

/** Set a cow's price. An empty box clears it. */
export async function setCowPrice(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const price = num(fd, "price", { max: 1e8 });
    const cow = await cows.setPrice(text(fd, "cowId", { required: true }), price);
    return price === undefined ? `Price cleared for ${cow.name}` : `Price saved for ${cow.name}`;
  });
}

export async function removeCow(fd: FormData) {
  await requireAuthority();
  await cows.removeCow(String(fd.get("cowId") ?? ""));
  revalidatePath("/", "layout");
  redirect("/cows");
}

export async function addHealthRecord(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    await cows.addHealthRecord({
      id: randomUUID(),
      cowId: text(fd, "cowId", { required: true }),
      date: date(fd, "date", { required: true })!,
      title: text(fd, "title", { required: true, max: 120 }),
      ...withOptional("details", optionalText(fd, "details")),
      createdBy: user.id,
    });
    return "Health record added.";
  });
}

export async function addVaccination(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const given = date(fd, "date", { required: true })!;
    const nextDue = date(fd, "nextDue");
    if (nextDue && nextDue <= given) throw new FormError("Next due date must be after the date given.");
    await cows.addVaccination({
      id: randomUUID(),
      cowId: text(fd, "cowId", { required: true }),
      date: given,
      vaccine: text(fd, "vaccine", { required: true, max: 80 }),
      ...withOptional("nextDue", nextDue),
      createdBy: user.id,
    });
    return "Vaccination logged.";
  });
}

function withOptional<K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, V>);
}
