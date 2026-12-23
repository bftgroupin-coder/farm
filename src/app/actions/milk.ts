"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAuthority } from "@/lib/auth";
import { removeMilk, removeSupply, saveMilkEntry, updateMilk, updateSupply } from "@/lib/data/milk";
import { formatDate, todayISO } from "@/lib/dates";
import { date, FormError, num, oneOf, text } from "@/lib/form";
import { litres } from "@/lib/format";
import { MILK_SESSIONS, type ActionState, type MilkRecord, type SupplyRecord } from "@/lib/types";
import { run } from "./run";

/**
 * The Record milk form: a milking (session + litres + fat + SNF), a supply to a
 * buyer (litres + rate), or both for the same date. Each half is optional,
 * but a half that is started must be complete. The buyer and rate boxes come
 * pre-filled, so the supply only counts as started once litres supplied are
 * entered; a rate on its own is ignored.
 */
export async function saveMilk(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const day = date(fd, "date", { required: true })!;
    if (day > todayISO()) throw new FormError("You can't record milk for a future date.");

    const collected = num(fd, "litres", { min: 0.1, max: 10000 });
    const { fat, snf } = readQuality(fd);
    const supplied = num(fd, "supplied", { min: 0.1, max: 10000 });
    const rate = num(fd, "rate", { min: 0, max: 1000 });
    const buyer = text(fd, "buyer", { max: 80 });

    if (collected == null && fat != null) throw new FormError("Enter the litres collected along with the fat %.");
    if (collected == null && snf != null) throw new FormError("Enter the litres collected along with the SNF %.");
    if (collected == null && supplied == null) throw new FormError("Enter the litres collected, the litres supplied, or both.");
    if (supplied != null && !buyer) throw new FormError("Please fill in who the milk was supplied to.");
    if (supplied != null && rate == null) throw new FormError("Please enter the rate per litre.");

    const milk: MilkRecord | undefined =
      collected != null
        ? {
            id: randomUUID(),
            date: day,
            session: oneOf(fd, "session", MILK_SESSIONS),
            litres: collected,
            ...(fat != null ? { fat } : {}),
            ...(snf != null ? { snf } : {}),
            recordedBy: user.id,
          }
        : undefined;
    const supply: SupplyRecord | undefined =
      supplied != null ? { id: randomUUID(), date: day, buyer, litres: supplied, rate: rate!, recordedBy: user.id } : undefined;

    await saveMilkEntry({ milk, supply }, (existing) => {
      const clash = milk && existing.find((m) => m.date === milk.date && m.session === milk.session);
      if (clash) {
        throw new FormError(
          `${clash.session} milk for ${formatDate(clash.date)} is already recorded (${litres(clash.litres)}). Delete that entry first to replace it.`,
        );
      }
    });

    const parts = [milk && `${milk.session.toLowerCase()} milking of ${litres(milk.litres)}`, supply && `supply of ${litres(supply.litres)} to ${supply.buyer}`];
    const saved = parts.filter(Boolean).join(" and ");
    return `${saved.charAt(0).toUpperCase()}${saved.slice(1)} saved for ${formatDate(day)}.`;
  });
}

export async function deleteMilkEntry(fd: FormData) {
  await requireAuthority();
  const id = String(fd.get("id") ?? "");
  if (fd.get("kind") === "supply") await removeSupply(id);
  else await removeMilk(id);
  revalidatePath("/", "layout");
}

/** The milk test results: fat % and SNF %, each optional. */
function readQuality(fd: FormData): Pick<MilkRecord, "fat" | "snf"> {
  return { fat: num(fd, "fat", { min: 0.1, max: 15 }), snf: num(fd, "snf", { min: 0.1, max: 15, name: "SNF" }) };
}

/** Correct a saved milking (session, litres, fat, SNF) or supply (buyer, litres, rate). */
export async function updateMilkEntry(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const id = text(fd, "id", { required: true });
    if (fd.get("kind") === "supply") {
      const buyer = text(fd, "buyer", { required: true, max: 80 });
      const supplied = num(fd, "litres", { required: true, min: 0.1, max: 10000 })!;
      const rate = num(fd, "rate", { required: true, min: 0, max: 1000 })!;
      await updateSupply(id, { buyer, litres: supplied, rate });
      return `Supply to ${buyer} updated.`;
    }
    const session = oneOf(fd, "session", MILK_SESSIONS);
    await updateMilk(id, { session, litres: num(fd, "litres", { required: true, min: 0.1, max: 10000 })!, ...readQuality(fd) }, (others) => {
      if (others.some((m) => m.session === session)) throw new FormError(`${session} milk for that day is already recorded. Change that entry instead.`);
    });
    return `${session} milking updated.`;
  });
}
