"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthority } from "@/lib/auth";
import { removeBatchVaccinations } from "@/lib/data/goat-vaccinations";
import * as goatData from "@/lib/data/goats";
import { todayISO } from "@/lib/dates";
import { date, FormError, optionalText, text } from "@/lib/form";
import { rupees } from "@/lib/format";
import { MAX_GOAT_ROWS, normalizeTag } from "@/lib/goats";
import type { ActionState, Goat } from "@/lib/types";
import { run } from "./run";

/**
 * The entry forms post one value per row for each column (`tag`, `weight`, …),
 * so one goat and a table of sixty go through the same code.
 * Rows left completely blank are ignored; a save is all-or-nothing.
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
  if (rows.length > MAX_GOAT_ROWS) throw new FormError(`Enter at most ${MAX_GOAT_ROWS} goats at a time.`);
  return rows;
}

function rowNumber(raw: string, what: string, where: string, { min, max }: { min: number; max: number }): number {
  if (!raw) throw new FormError(`${where}: enter the ${what}.`);
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n) || n < min || n > max) throw new FormError(`${where}: ${what} must be between ${min} and ${max.toLocaleString("en-IN")}.`);
  return n;
}

function pastDate(fd: FormData, what: string): string {
  const d = date(fd, "date", { required: true })!;
  if (d > todayISO()) throw new FormError(`${what} can't be in the future.`);
  return d;
}

/**
 * Buy goats: into a new batch (`batch` = "new", with its name and date) or
 * into a batch that already exists (`batch` = its id).
 */
export async function addGoatPurchases(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  let batchId = "";
  const result = await run(async () => {
    const single = fd.get("mode") === "single";
    const target = text(fd, "batch", { required: true });
    const seen = new Set<string>();
    const rows = readRows(fd, ["tag", "weight", "price"] as const);
    if (rows.length === 0) throw new FormError("Enter at least one goat.");
    const now = new Date().toISOString();
    const goats = rows.map(({ row, values }) => {
      const where = single ? "Goat" : `Row ${row}`;
      const tag = normalizeTag(values.tag);
      if (!tag) throw new FormError(`${where}: enter the goat ID.`);
      if (tag.length > 20) throw new FormError(`${where}: goat ID is too long.`);
      if (seen.has(tag)) throw new FormError(`${where}: ${tag} is entered twice.`);
      seen.add(tag);
      return {
        id: randomUUID(),
        tag,
        purchaseWeight: rowNumber(values.weight, "weight", where, { min: 0.5, max: 200 }),
        purchasePrice: rowNumber(values.price, "purchase price", where, { min: 1, max: 1e7 }),
        createdBy: user.id,
        createdAt: now,
      };
    });
    const total = goats.reduce((a, g) => a + g.purchasePrice, 0);
    const what = goats.length === 1 ? goats[0]!.tag : `${goats.length} goats (${rupees(total)})`;

    if (target === "new") {
      const name = text(fd, "batchName", { required: true, max: 40 });
      const purchaseDate = pastDate(fd, "Purchase date");
      const seller = optionalText(fd, "seller", 80);
      const batch = { id: randomUUID(), name, purchaseDate, ...(seller ? { seller } : {}), createdBy: user.id, createdAt: now };
      const full: Goat[] = goats.map((g) => ({ ...g, batchId: batch.id, purchaseDate, ...(seller ? { seller } : {}) }));
      await goatData.createBatch(batch, full);
      batchId = batch.id;
      return `${name} saved with ${what}.`;
    }

    const batch = await goatData.addGoatsToBatch(target, goats);
    batchId = batch.id;
    return `${what} added to ${batch.name}.`;
  });
  // Open the batch the goats went into.
  if (result.ok && batchId) redirect(`/goats?batch=${batchId}&saved=${encodeURIComponent(result.message ?? "")}`);
  return result;
}

/** Sell the goats ticked in one batch. One `goatId`, `weight` and `amount` per goat. */
export async function recordGoatSales(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const batchId = text(fd, "batchId", { required: true });
    const saleDate = pastDate(fd, "Sale date");
    const buyer = optionalText(fd, "buyer", 80);
    const tags = fd.getAll("tag").map(String);

    const seen = new Set<string>();
    const lines = readRows(fd, ["goatId", "weight", "amount"] as const).map(({ row, values }) => {
      const where = tags[row - 1] || `Row ${row}`;
      if (!values.goatId) throw new FormError(`${where}: choose the goat.`);
      if (seen.has(values.goatId)) throw new FormError(`${where} is ticked twice.`);
      seen.add(values.goatId);
      return {
        goatId: values.goatId,
        weight: rowNumber(values.weight, "weight at sale", where, { min: 0.5, max: 200 }),
        amount: rowNumber(values.amount, "sale amount", where, { min: 1, max: 1e7 }),
      };
    });
    if (lines.length === 0) throw new FormError("Tick at least one goat to sell.");

    const sold = await goatData.recordSales(batchId, { date: saleDate, ...(buyer ? { buyer } : {}), recordedBy: user.id }, lines);
    const total = lines.reduce((a, l) => a + l.amount, 0);
    return sold.length === 1 ? `${sold[0]!.tag} sold for ${rupees(total)}.` : `${sold.length} goats sold for ${rupees(total)}.`;
  });
}

/** Correct one goat: its ID, purchase weight and price, and its sale if it was sold. */
export async function updateGoat(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const goatId = text(fd, "goatId", { required: true });
    const tag = normalizeTag(text(fd, "tag", { required: true }));
    if (tag.length > 20) throw new FormError("Goat ID is too long.");
    const field = (key: string) => String(fd.get(key) ?? "").trim();
    const sold = fd.get("sold") === "yes";
    const saleBuyer = sold ? optionalText(fd, "buyer", 80) : undefined;
    const saved = await goatData.updateGoat(goatId, {
      tag,
      purchaseWeight: rowNumber(field("weight"), "weight", "Goat", { min: 0.5, max: 200 }),
      purchasePrice: rowNumber(field("price"), "purchase price", "Goat", { min: 1, max: 1e7 }),
      ...(sold
        ? {
            sale: {
              date: pastDate(fd, "Sale date"),
              weight: rowNumber(field("saleWeight"), "weight at sale", "Goat", { min: 0.5, max: 200 }),
              amount: rowNumber(field("saleAmount"), "sale amount", "Goat", { min: 1, max: 1e7 }),
              ...(saleBuyer ? { buyer: saleBuyer } : {}),
            },
          }
        : {}),
    });
    return `${saved.tag} updated.`;
  });
}

/** Correct a batch's name, purchase date or seller. */
export async function updateGoatBatch(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const batchId = text(fd, "batchId", { required: true });
    const seller = optionalText(fd, "seller", 80);
    const saved = await goatData.updateBatch(batchId, {
      name: text(fd, "batchName", { required: true, max: 40 }),
      purchaseDate: pastDate(fd, "Purchase date"),
      ...(seller ? { seller } : {}),
    });
    return `${saved.name} updated.`;
  });
}

/** Put a sold goat back on the farm (for a sale entered by mistake). */
export async function undoGoatSale(fd: FormData) {
  await requireAuthority();
  await goatData.undoSale(String(fd.get("goatId") ?? ""));
  revalidatePath("/", "layout");
}

/** Remove a goat entered by mistake. */
export async function removeGoat(fd: FormData) {
  await requireAuthority();
  await goatData.removeGoat(String(fd.get("goatId") ?? ""));
  revalidatePath("/", "layout");
}

/** Delete a whole batch entered by mistake. */
export async function removeGoatBatch(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  const result = await run(async () => {
    const batchId = text(fd, "batchId", { required: true });
    await goatData.removeBatch(batchId);
    // Its vaccinations (and their cost expenses) go with it.
    await removeBatchVaccinations(batchId);
    return "Batch deleted.";
  });
  if (result.ok) redirect("/goats");
  return result;
}
