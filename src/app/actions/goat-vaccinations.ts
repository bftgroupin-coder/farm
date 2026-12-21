"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthority } from "@/lib/auth";
import { listExpenses } from "@/lib/data/expenses";
import { addGoatVaccination, completeGoatVaccination, listGoatVaccinations, removeGoatVaccination, updateGoatVaccination } from "@/lib/data/goat-vaccinations";
import { listBatches, listGoats } from "@/lib/data/goats";
import { formatDate, todayISO } from "@/lib/dates";
import { date, FormError, num, optionalText, text } from "@/lib/form";
import { onFarmOn } from "@/lib/goat-vaccination";
import type { ActionState, Expense, GoatDose, GoatVaccination } from "@/lib/types";
import { run } from "./run";

/**
 * The Record vaccination form. Three ways in:
 *   mode=plan               plan a dose for a batch on a date
 *   mode=given              record a dose given to the ticked goats of a batch
 *   mode=given + plannedId  mark a planned dose as given ("Mark done")
 * A given dose may carry a cost (saved as a linked Goats expense) and a next
 * dose date (saved as a new planned dose).
 */
export async function saveGoatVaccination(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  const plannedId = String(fd.get("plannedId") ?? "");
  const result = await run(async () => {
    const today = todayISO();
    const now = new Date().toISOString();
    const [batches, planned] = await Promise.all([listBatches(), plannedId ? listGoatVaccinations() : Promise.resolve([])]);

    // Completing a planned dose: its batch and vaccine are fixed.
    const plan = plannedId ? planned.find((v) => v.id === plannedId) : undefined;
    if (plannedId && !plan) throw new FormError("That planned dose no longer exists. Reload the page.");
    const batch = batches.find((b) => b.id === (plan?.batchId ?? text(fd, "batchId", { required: true })));
    if (!batch) throw new FormError("Please choose a batch.");
    const vaccine = plan?.vaccine ?? text(fd, "vaccine", { required: true, max: 80 });

    if (!plan && fd.get("mode") === "plan") {
      const due = date(fd, "due", { required: true })!;
      if (due < today) throw new FormError("A planned dose must be due today or later. To record one already given, choose “Given”.");
      await addGoatVaccination({ id: randomUUID(), batchId: batch.id, vaccine, due, createdBy: user.id, createdAt: now });
      return `${vaccine} planned for ${batch.name} on ${formatDate(due)}.`;
    }

    const given = date(fd, "date", { required: true })!;
    if (given > today) throw new FormError("The date given can't be in the future. To plan a dose, choose “Plan”.");
    const inBatch = (await listGoats()).filter((g) => g.batchId === batch.id && onFarmOn(g, given));
    const ticked = new Set(fd.getAll("goat").map(String));
    const goatIds = inBatch.filter((g) => ticked.has(g.id)).map((g) => g.id);
    if (ticked.size > goatIds.length) throw new FormError(`Some goats you ticked weren't in ${batch.name} on ${formatDate(given)}. Reload the page and try again.`);
    if (!goatIds.length) throw new FormError("Tick at least one goat that was given the dose.");

    const cost = num(fd, "cost", { min: 1, max: 1e7 });
    const nextDue = date(fd, "nextDue");
    if (nextDue && nextDue <= given) throw new FormError("The next dose must be due after the date given.");
    const by = optionalText(fd, "by", 80);

    const id = plan?.id ?? randomUUID();
    const expense: Expense | undefined = cost
      ? {
          id: randomUUID(),
          date: given,
          category: "Veterinary & medicine",
          section: "goats",
          description: `${vaccine} — ${batch.name}, ${goatIds.length} goat${goatIds.length === 1 ? "" : "s"}`,
          amount: cost,
          addedBy: user.id,
          addedAt: now,
          goatVaccinationId: id,
        }
      : undefined;
    const dose: GoatDose = { date: given, goatIds, batchSize: inBatch.length, by, cost, expenseId: expense?.id, recordedBy: user.id };
    for (const k of ["by", "cost", "expenseId"] as const) if (dose[k] === undefined) delete dose[k];
    const next: GoatVaccination | undefined = nextDue ? { id: randomUUID(), batchId: batch.id, vaccine, due: nextDue, createdBy: user.id, createdAt: now } : undefined;

    if (plan) await completeGoatVaccination(plan.id, dose, { expense, next });
    else await addGoatVaccination({ id, batchId: batch.id, vaccine, given: dose, createdBy: user.id, createdAt: now }, { expense, next });

    return [
      `${vaccine} saved for ${goatIds.length} of ${inBatch.length} goats in ${batch.name}.`,
      expense ? " Cost added to Expenses." : "",
      next ? ` Next dose planned for ${formatDate(next.due!)}.` : "",
    ].join("");
  });
  // Back to the schedule, which shows what was saved.
  if (result.ok) redirect(`/goats/vaccination?saved=${encodeURIComponent(result.message ?? "Saved.")}`);
  return result;
}

/**
 * The Edit page. A planned dose: vaccine and due date. A given dose: vaccine,
 * date, the goats ticked, who gave it and the cost, which keeps its linked
 * expense in step (added, changed, or deleted when the cost is cleared). The
 * batch stays the same: for another batch, delete the dose and record it again.
 */
export async function editGoatVaccination(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  const id = String(fd.get("editId") ?? "");
  const result = await run(async () => {
    const today = todayISO();
    const [doses, batches] = await Promise.all([listGoatVaccinations(), listBatches()]);
    const v = doses.find((x) => x.id === id);
    if (!v) throw new FormError("That dose no longer exists. Reload the page.");
    const batch = batches.find((b) => b.id === v.batchId);
    if (!batch) throw new FormError("That dose's batch was deleted.");
    const vaccine = text(fd, "vaccine", { required: true, max: 80 });

    if (!v.given) {
      const due = date(fd, "due", { required: true })!;
      await updateGoatVaccination({ ...v, vaccine, due });
      return `${vaccine} for ${batch.name} updated: due ${formatDate(due)}.`;
    }

    const given = date(fd, "date", { required: true })!;
    if (given > today) throw new FormError("The date given can't be in the future.");
    const inBatch = (await listGoats()).filter((g) => g.batchId === batch.id && onFarmOn(g, given));
    const ticked = new Set(fd.getAll("goat").map(String));
    const goatIds = inBatch.filter((g) => ticked.has(g.id)).map((g) => g.id);
    if (ticked.size > goatIds.length) throw new FormError(`Some goats you ticked weren't in ${batch.name} on ${formatDate(given)}. Reload the page and try again.`);
    if (!goatIds.length) throw new FormError("Tick at least one goat that was given the dose.");
    const cost = num(fd, "cost", { min: 1, max: 1e7 });
    const by = optionalText(fd, "by", 80);

    const old = v.given;
    const description = `${vaccine} — ${batch.name}, ${goatIds.length} goat${goatIds.length === 1 ? "" : "s"}`;
    let expense: Expense | undefined;
    if (cost) {
      // Keep the expense's own fields (its bill, who added it) and change what the dose sets.
      const existing = old.expenseId ? (await listExpenses()).find((e) => e.id === old.expenseId) : undefined;
      expense = {
        ...(existing ?? {
          id: randomUUID(),
          category: "Veterinary & medicine",
          section: "goats",
          addedBy: user.id,
          addedAt: new Date().toISOString(),
          goatVaccinationId: v.id,
        }),
        date: given,
        amount: cost,
        description,
      } as Expense;
    }
    const dose: GoatDose = { ...old, date: given, goatIds, batchSize: inBatch.length, by, cost, expenseId: expense?.id };
    for (const k of ["by", "cost", "expenseId"] as const) if (dose[k] === undefined) delete dose[k];
    await updateGoatVaccination({ ...v, vaccine, given: dose }, { expense, removeExpense: !cost && !!old.expenseId });

    return [
      `${vaccine} updated: ${goatIds.length} of ${inBatch.length} goats in ${batch.name}.`,
      cost && !old.expenseId ? " Cost added to Expenses." : "",
      cost && old.expenseId && cost !== old.cost ? " Expenses updated." : "",
      !cost && old.expenseId ? " Its cost came off Expenses." : "",
    ].join("");
  });
  if (result.ok) {
    revalidatePath("/", "layout");
    redirect(`/goats/vaccination?saved=${encodeURIComponent(result.message ?? "Saved.")}`);
  }
  return result;
}

export async function deleteGoatVaccination(fd: FormData) {
  await requireAuthority();
  await removeGoatVaccination(String(fd.get("id") ?? ""));
  revalidatePath("/", "layout");
  // Deleted from its own page: back to the schedule.
  if (fd.get("returnTo") === "schedule") redirect(`/goats/vaccination?saved=${encodeURIComponent("Vaccination deleted.")}`);
}
