"use server";

import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { requireAuthority } from "@/lib/auth";
import { mutate, UPLOAD_DIR } from "@/lib/db";
import { date, FormError, num, oneOf, text } from "@/lib/form";
import { rupees } from "@/lib/format";
import { EXPENSE_CATEGORIES, type ActionState } from "@/lib/types";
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
    const expense = {
      id: randomUUID(),
      date: date(fd, "date", { required: true })!,
      category: oneOf(fd, "category", EXPENSE_CATEGORIES),
      description: text(fd, "description", { required: true, max: 160 }),
      amount: num(fd, "amount", { required: true, min: 1, max: 1e8 })!,
      addedBy: user.id,
      bill: undefined as { file: string; name: string; type: string } | undefined,
    };

    const bill = fd.get("bill");
    if (bill instanceof File && bill.size > 0) {
      const ext = BILL_TYPES[bill.type];
      if (!ext) throw new FormError("Bills must be a photo (JPG, PNG, WEBP, HEIC) or a PDF.");
      if (bill.size > MAX_BILL_BYTES) throw new FormError("Bill file is too large (max 5 MB).");
      const file = `${expense.id}${ext}`;
      await mkdir(UPLOAD_DIR, { recursive: true });
      await writeFile(path.join(UPLOAD_DIR, file), Buffer.from(await bill.arrayBuffer()));
      expense.bill = { file, name: bill.name.slice(0, 120), type: bill.type };
    }

    await mutate((db) => {
      db.expenses.push(expense);
    });
    return `Expense of ${rupees(expense.amount)} saved.`;
  });
}

export async function deleteExpense(fd: FormData) {
  await requireAuthority();
  const id = String(fd.get("id") ?? "");
  const removed = await mutate((db) => {
    const e = db.expenses.find((x) => x.id === id);
    db.expenses = db.expenses.filter((x) => x.id !== id);
    return e;
  });
  if (removed?.bill) await unlink(path.join(UPLOAD_DIR, removed.bill.file)).catch(() => {});
  revalidatePath("/", "layout");
}
