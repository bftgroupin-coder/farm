"use server";

import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthority } from "@/lib/auth";
import * as expenses from "@/lib/data/expenses";
import { setGoatVaccinationCost } from "@/lib/data/goat-vaccinations";
import { removePayment } from "@/lib/data/staff";
import { UPLOAD_DIR } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { date, FormError, num, oneOf, text } from "@/lib/form";
import { rupees } from "@/lib/format";
import { EXPENSE_CATEGORIES, EXPENSE_SECTIONS, type ActionState, type Expense } from "@/lib/types";
import { run } from "./run";

const MAX_BILL_BYTES = 5 * 1024 * 1024;
const BILL_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "application/pdf": ".pdf",
};

export async function addExpense(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const id = randomUUID();
    const fields = readFields(fd);
    const bill = await saveBill(fd, id);
    await expenses.createExpense({ id, ...fields, ...(bill ? { bill } : {}), addedBy: user.id, addedAt: new Date().toISOString() });
    return `Expense of ${rupees(fields.amount)} saved.`;
  });
}

/** Change a saved expense. Choosing a new bill replaces the old file; leaving it empty keeps it. */
export async function updateExpense(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  const id = text(fd, "id", { required: true });
  const result = await run(async () => {
    if ((await expenses.getExpense(id))?.salaryPaymentId) throw new FormError("This is a salary payment: change it on the Staff salary page.");
    const fields = readFields(fd);
    const bill = await saveBill(fd, `${id}-${Date.now()}`);
    const before = await expenses.updateExpense(id, { ...fields, ...(bill ? { bill } : {}) });
    if (bill && before.bill) await deleteBillFile(before.bill.file);
    // A vaccine's cost follows its expense.
    if (before.goatVaccinationId && before.amount !== fields.amount) await setGoatVaccinationCost(before.goatVaccinationId, fields.amount);
    return "Expense updated.";
  });
  if (result.ok) redirect(returnTo(fd));
  return result;
}

export async function deleteExpense(fd: FormData) {
  await requireAuthority();
  const id = String(fd.get("id") ?? "");
  const linked = (await expenses.getExpense(id))?.salaryPaymentId;
  // A salary expense goes with its payment, or the payroll would still count it.
  const removed = linked ? (await removePayment(linked), null) : await expenses.removeExpense(id);
  if (removed?.bill) await deleteBillFile(removed.bill.file);
  // The vaccination stays on record, without a cost.
  if (removed?.goatVaccinationId) await setGoatVaccinationCost(removed.goatVaccinationId, undefined);
  revalidatePath("/", "layout");
  redirect(returnTo(fd));
}

function readFields(fd: FormData): Pick<Expense, "date" | "category" | "section" | "description" | "amount"> {
  const day = date(fd, "date", { required: true })!;
  if (day > todayISO()) throw new FormError("The date can't be in the future.");
  return {
    date: day,
    category: oneOf(fd, "category", EXPENSE_CATEGORIES),
    // Older callers don't send one: those are whole-farm costs.
    section: fd.get("section") ? oneOf(fd, "section", EXPENSE_SECTIONS) : "farm",
    description: text(fd, "description", { required: true, max: 160 }),
    amount: num(fd, "amount", { required: true, min: 1, max: 1e8 })!,
  };
}

/** Store an uploaded bill photo or PDF, if one was chosen. */
async function saveBill(fd: FormData, name: string): Promise<Expense["bill"]> {
  const bill = fd.get("bill");
  if (!(bill instanceof File) || bill.size === 0) return undefined;
  const ext = BILL_TYPES[bill.type];
  if (!ext) throw new FormError("Bills must be a photo (JPG, PNG, WEBP, HEIC) or a PDF.");
  if (bill.size > MAX_BILL_BYTES) throw new FormError("Bill file is too large (max 5 MB).");
  const file = `${name}${ext}`;
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, file), Buffer.from(await bill.arrayBuffer()));
  return { file, name: bill.name.slice(0, 120), type: bill.type };
}

async function deleteBillFile(file: string) {
  await unlink(path.join(UPLOAD_DIR, path.basename(file))).catch(() => {});
}

/** Back to the expenses list the form was opened from, without the edit param. */
function returnTo(fd: FormData): string {
  const back = String(fd.get("returnTo") ?? "");
  return back.startsWith("/expenses") && !back.startsWith("//") ? back : "/expenses";
}
