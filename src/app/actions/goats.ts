"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAuthority } from "@/lib/auth";
import { mutate } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { date, FormError, optionalText } from "@/lib/form";
import { rupees } from "@/lib/format";
import { MAX_GOAT_ROWS, normalizeTag } from "@/lib/goats";
import type { ActionState, Goat } from "@/lib/types";
import { run } from "./run";

/**
 * Both entry forms post one value per row for each column (`tag`, `weight`, …),
 * so a single goat and a table of sixty goats go through the same code.
 * Rows left completely blank are ignored; a batch is saved all-or-nothing.
 */
function readRows<K extends string>(fd: FormData, keys: readonly K[]): { row: number; values: Record<K, string> }[] {
  const columns = keys.map((k) => fd.getAll(k).map((v) => String(v).trim()));
  const count = Math.max(0, ...columns.map((c) => c.length));
  const rows = [];
  for (let i = 0; i < count; i++) {
    const values = Object.fromEntries(keys.map((k, j) => [k, columns[j]![i] ?? ""])) as Record<K, string>;
    if (keys.every((k) => !values[k])) continue;
    rows.push({ row: i + 1, values });
  }
  if (rows.length === 0) throw new FormError("Enter at least one goat.");
  if (rows.length > MAX_GOAT_ROWS) throw new FormError(`Enter at most ${MAX_GOAT_ROWS} goats at a time.`);
  return rows;
}

function rowNumber(raw: string, what: string, where: string, { min, max }: { min: number; max: number }): number {
  if (!raw) throw new FormError(`${where}: enter the ${what}.`);
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n) || n < min || n > max) throw new FormError(`${where}: ${what} must be between ${min} and ${max.toLocaleString("en-IN")}.`);
  return n;
}

export async function addGoatPurchases(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const purchaseDate = date(fd, "date", { required: true })!;
    if (purchaseDate > todayISO()) throw new FormError("Purchase date can't be in the future.");
    const seller = optionalText(fd, "seller", 80);
    const single = fd.get("mode") === "single";

    const seen = new Set<string>();
    const goats: Goat[] = readRows(fd, ["tag", "weight", "price"] as const).map(({ row, values }) => {
      const where = single ? "Goat" : `Row ${row}`;
      const tag = normalizeTag(values.tag);
      if (!tag) throw new FormError(`${where}: enter the goat ID.`);
      if (tag.length > 20) throw new FormError(`${where}: goat ID is too long.`);
      if (seen.has(tag)) throw new FormError(`${where}: ${tag} is entered twice.`);
      seen.add(tag);
      return {
        id: randomUUID(),
        tag,
        purchaseDate,
        purchaseWeight: rowNumber(values.weight, "weight", where, { min: 0.5, max: 200 }),
        purchasePrice: rowNumber(values.price, "purchase price", where, { min: 1, max: 1e7 }),
        seller,
        createdBy: user.id,
        createdAt: new Date().toISOString(),
      };
    });

    await mutate((db) => {
      const taken = new Set(db.goats.map((g) => g.tag));
      const clash = goats.filter((g) => taken.has(g.tag)).map((g) => g.tag);
      if (clash.length) {
        throw new FormError(`${clash.slice(0, 5).join(", ")}${clash.length > 5 ? "…" : ""} ${clash.length === 1 ? "is" : "are"} already on the register. Use a different ID.`);
      }
      db.goats.push(...goats);
    });

    const total = goats.reduce((a, g) => a + g.purchasePrice, 0);
    return goats.length === 1
      ? `${goats[0]!.tag} added (${rupees(total)}).`
      : `${goats.length} goats added (${goats[0]!.tag}–${goats.at(-1)!.tag}, ${rupees(total)} total).`;
  });
}

export async function recordGoatSales(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const saleDate = date(fd, "date", { required: true })!;
    if (saleDate > todayISO()) throw new FormError("Sale date can't be in the future.");
    const buyer = optionalText(fd, "buyer", 80);

    const seen = new Set<string>();
    const sales = readRows(fd, ["tag", "weight", "amount"] as const).map(({ row, values }) => {
      const where = `Row ${row}`;
      const tag = normalizeTag(values.tag);
      if (!tag) throw new FormError(`${where}: enter the goat ID.`);
      if (seen.has(tag)) throw new FormError(`${where}: ${tag} is entered twice.`);
      seen.add(tag);
      return {
        where,
        tag,
        weight: rowNumber(values.weight, "weight at sale", where, { min: 0.5, max: 200 }),
        amount: rowNumber(values.amount, "sale amount", where, { min: 1, max: 1e7 }),
      };
    });

    await mutate((db) => {
      // Check every row before changing anything.
      const matched = sales.map((s) => {
        const goat = db.goats.find((g) => g.tag === s.tag);
        if (!goat) throw new FormError(`${s.where}: no goat with ID ${s.tag}.`);
        if (goat.sale) throw new FormError(`${s.where}: ${s.tag} was already sold on ${goat.sale.date}.`);
        if (saleDate < goat.purchaseDate) throw new FormError(`${s.where}: ${s.tag} was bought on ${goat.purchaseDate}, after this sale date.`);
        return { goat, s };
      });
      for (const { goat, s } of matched) {
        goat.sale = { date: saleDate, weight: s.weight, amount: s.amount, buyer, recordedBy: user.id };
      }
    });

    const total = sales.reduce((a, s) => a + s.amount, 0);
    return sales.length === 1 ? `${sales[0]!.tag} sold for ${rupees(total)}.` : `${sales.length} goats sold for ${rupees(total)}.`;
  });
}

/** Put a sold goat back on the farm (for a sale entered by mistake). */
export async function undoGoatSale(fd: FormData) {
  await requireAuthority();
  const id = String(fd.get("goatId") ?? "");
  await mutate((db) => {
    const goat = db.goats.find((g) => g.id === id);
    if (goat) delete goat.sale;
  });
  revalidatePath("/", "layout");
}

/** Remove a goat entered by mistake. */
export async function removeGoat(fd: FormData) {
  await requireAuthority();
  const id = String(fd.get("goatId") ?? "");
  await mutate((db) => {
    db.goats = db.goats.filter((g) => g.id !== id);
  });
  revalidatePath("/", "layout");
}
