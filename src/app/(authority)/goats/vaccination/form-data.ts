import "server-only";
import type { EditDose, FormBatch, PlannedDose } from "@/components/goat-vaccination-form";
import { listGoatVaccinations } from "@/lib/data/goat-vaccinations";
import { listBatches, listGoats } from "@/lib/data/goats";
import { listStaff } from "@/lib/data/staff";
import { todayISO } from "@/lib/dates";
import { dueLabel } from "@/lib/farm";
import { GOAT_VACCINES } from "@/lib/types";

/**
 * What the vaccination form needs: batches with goats on the farm, vaccine and
 * giver suggestions, and the planned dose to mark done (if `plannedId` names
 * one that is not given yet; `planned` is null when it doesn't), or the dose
 * to edit (if `editId` names one whose batch still exists; else `edit` is null).
 */
export async function vaccinationFormData(plannedId?: string, editId?: string) {
  const [vaccinations, batches, goats, staff] = await Promise.all([listGoatVaccinations(), listBatches(), listGoats(), listStaff()]);
  const today = todayISO();
  const dose = plannedId ? vaccinations.find((v) => v.id === plannedId && !v.given && batches.some((b) => b.id === v.batchId)) : undefined;
  const editing = editId ? vaccinations.find((v) => v.id === editId && batches.some((b) => b.id === v.batchId)) : undefined;
  const onFarm = (batchId: string) => goats.some((g) => g.batchId === batchId && !g.sale);

  const formBatches: FormBatch[] = batches
    .filter((b) => onFarm(b.id) || b.id === dose?.batchId || b.id === editing?.batchId)
    .map((b) => ({
      id: b.id,
      name: b.name,
      goats: goats.filter((g) => g.batchId === b.id).map((g) => ({ id: g.id, tag: g.tag, purchaseDate: g.purchaseDate, ...(g.sale ? { soldOn: g.sale.date } : {}) })),
    }));
  const planned: PlannedDose | null = dose ? { id: dose.id, batchId: dose.batchId, vaccine: dose.vaccine, dueText: dueLabel(dose.due!, today) } : null;

  const edit: EditDose | null = editing
    ? {
        id: editing.id,
        batchId: editing.batchId,
        vaccine: editing.vaccine,
        ...(editing.due ? { due: editing.due } : {}),
        ...(editing.given
          ? { given: { date: editing.given.date, goatIds: editing.given.goatIds, by: editing.given.by ?? "", cost: editing.given.cost ?? null } }
          : {}),
      }
    : null;

  return {
    today,
    batches: formBatches,
    vaccines: [...new Set([...GOAT_VACCINES, ...vaccinations.map((v) => v.vaccine)])],
    givers: [...new Set([...vaccinations.flatMap((v) => (v.given?.by ? [v.given.by] : [])), ...staff.filter((s) => s.active).map((s) => s.name)])],
    planned,
    edit,
  };
}
