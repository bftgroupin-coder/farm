import "server-only";
import { mutate, readDb } from "@/lib/db";
import { FormError } from "@/lib/form";
import type { FarmData, Goat, GoatBatch, GoatSale } from "@/lib/types";

/**
 * Goat data, kept in the local farm store (data/farm.json). Goats are bought
 * in batches: every goat belongs to one batch, and sales are recorded per
 * goat. Pages and server actions call these; nothing else touches the records.
 *
 * Every write runs inside `mutate`, which applies changes one at a time, so a
 * check and the change it guards can't be split by another request.
 */

/** Newest batch first. */
export async function listBatches(): Promise<GoatBatch[]> {
  return (await readDb()).goatBatches.sort(
    (a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt),
  );
}

/** Every goat on the register, in tag order (G001, G002, … G010). */
export async function listGoats(): Promise<Goat[]> {
  return (await readDb()).goats.sort((a, b) => a.tag.localeCompare(b.tag, "en", { numeric: true }));
}

function findBatch(db: FarmData, id: string): GoatBatch {
  const batch = db.goatBatches.find((b) => b.id === id);
  if (!batch) throw new FormError("That batch no longer exists.");
  return batch;
}

function assertTagsFree(db: FarmData, tags: string[]) {
  const existing = new Set(db.goats.map((g) => g.tag));
  const taken = tags.filter((t) => existing.has(t));
  if (taken.length) {
    const list = `${taken.slice(0, 5).join(", ")}${taken.length > 5 ? "…" : ""}`;
    throw new FormError(`${list} ${taken.length === 1 ? "is" : "are"} already on the register. Use a different ID.`);
  }
}

/** Save a new batch with its goats. Nothing is saved if any goat ID is taken. */
export async function createBatch(batch: GoatBatch, goats: Goat[]) {
  await mutate((db) => {
    if (db.goatBatches.some((b) => b.name === batch.name)) {
      throw new FormError(`There is already a batch called ${batch.name}. Choose another name.`);
    }
    assertTagsFree(db, goats.map((g) => g.tag));
    db.goatBatches.push(batch);
    db.goats.push(...goats);
  });
}

/** Add more goats to a batch that already exists. They take the batch's purchase date. */
export async function addGoatsToBatch(batchId: string, goats: Omit<Goat, "batchId" | "purchaseDate">[]): Promise<GoatBatch> {
  return mutate((db) => {
    const batch = findBatch(db, batchId);
    const full: Goat[] = goats.map((g) => ({ ...g, batchId: batch.id, purchaseDate: batch.purchaseDate }));
    if (batch.seller) for (const g of full) g.seller ??= batch.seller;
    assertTagsFree(db, full.map((g) => g.tag));
    db.goats.push(...full);
    return batch;
  });
}

export interface SaleLine {
  goatId: string;
  weight: number;
  amount: number;
}

/**
 * Record the sale of several goats from one batch on one day.
 * Every goat is checked first; if any can't be sold, nothing is saved.
 */
export async function recordSales(batchId: string, sale: Omit<GoatSale, "weight" | "amount">, lines: SaleLine[]): Promise<Goat[]> {
  return mutate((db) => {
    const batch = findBatch(db, batchId);
    const byId = new Map(db.goats.map((g) => [g.id, g]));
    for (const line of lines) {
      const goat = byId.get(line.goatId);
      if (!goat || goat.batchId !== batch.id) throw new FormError(`A goat you ticked is no longer in ${batch.name}. Reload the page and try again.`);
      if (goat.sale) throw new FormError(`${goat.tag} was already sold on ${goat.sale.date}.`);
      if (sale.date < goat.purchaseDate) throw new FormError(`${goat.tag} was bought on ${goat.purchaseDate}, after this sale date.`);
    }
    return lines.map((l) => {
      const goat = byId.get(l.goatId)!;
      goat.sale = { ...sale, weight: l.weight, amount: l.amount };
      return goat;
    });
  });
}

export interface GoatChanges {
  tag: string;
  purchaseWeight: number;
  purchasePrice: number;
  /** Only for a sold goat: the corrected sale. */
  sale?: Pick<GoatSale, "date" | "weight" | "amount" | "buyer">;
}

/** Correct a goat's details (and its sale, if sold). Returns the goat as saved. */
export async function updateGoat(goatId: string, changes: GoatChanges): Promise<Goat> {
  return mutate((db) => {
    const goat = db.goats.find((g) => g.id === goatId);
    if (!goat) throw new FormError("That goat is no longer on the register. Reload the page.");
    if (changes.tag !== goat.tag && db.goats.some((g) => g.id !== goat.id && g.tag === changes.tag)) {
      throw new FormError(`${changes.tag} is already on the register. Use a different ID.`);
    }
    goat.tag = changes.tag;
    goat.purchaseWeight = changes.purchaseWeight;
    goat.purchasePrice = changes.purchasePrice;
    if (goat.sale && changes.sale) {
      if (changes.sale.date < goat.purchaseDate) throw new FormError(`${goat.tag} was bought on ${goat.purchaseDate}, after this sale date.`);
      const { buyer, ...rest } = changes.sale;
      goat.sale = { ...goat.sale, ...rest };
      if (buyer) goat.sale.buyer = buyer;
      else delete goat.sale.buyer;
    }
    return goat;
  });
}

export interface BatchChanges {
  name: string;
  purchaseDate: string;
  seller?: string;
}

/**
 * Correct a batch's name, purchase date or seller. Its goats take the new
 * date, and the new seller where they had the batch's old one.
 */
export async function updateBatch(batchId: string, changes: BatchChanges): Promise<GoatBatch> {
  return mutate((db) => {
    const batch = findBatch(db, batchId);
    if (db.goatBatches.some((b) => b.id !== batch.id && b.name === changes.name)) {
      throw new FormError(`There is already a batch called ${changes.name}. Choose another name.`);
    }
    const goats = db.goats.filter((g) => g.batchId === batch.id);
    const firstSale = goats.map((g) => g.sale?.date).filter((d): d is string => !!d).sort()[0];
    if (firstSale && changes.purchaseDate > firstSale) throw new FormError(`Goats from this batch were sold on ${firstSale}, so it must have been bought on or before then.`);

    for (const g of goats) {
      g.purchaseDate = changes.purchaseDate;
      if (g.seller === batch.seller) {
        if (changes.seller) g.seller = changes.seller;
        else delete g.seller;
      }
    }
    batch.name = changes.name;
    batch.purchaseDate = changes.purchaseDate;
    if (changes.seller) batch.seller = changes.seller;
    else delete batch.seller;
    return batch;
  });
}

/** Put a sold goat back on the farm (for a sale entered by mistake). */
export async function undoSale(goatId: string) {
  await mutate((db) => {
    const goat = db.goats.find((g) => g.id === goatId);
    if (goat) delete goat.sale;
  });
}

/** Remove a goat entered by mistake. */
export async function removeGoat(goatId: string) {
  await mutate((db) => {
    db.goats = db.goats.filter((g) => g.id !== goatId);
  });
}

/** Delete a batch entered by mistake, with its goats. Refused once any goat in it is sold. */
export async function removeBatch(batchId: string) {
  await mutate((db) => {
    if (db.goats.some((g) => g.batchId === batchId && g.sale)) {
      throw new FormError("Goats from this batch have been sold, so it can't be deleted. Undo those sales first.");
    }
    db.goats = db.goats.filter((g) => g.batchId !== batchId);
    db.goatBatches = db.goatBatches.filter((b) => b.id !== batchId);
  });
}
