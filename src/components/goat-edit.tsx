"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { updateGoat, updateGoatBatch } from "@/app/actions/goats";
import type { ActionState } from "@/lib/types";
import { SubmitButton } from "./action-form";
import { Notice } from "./goat-entry";
import { ICON_BUTTON, PencilIcon } from "./ui";

export interface EditableGoat {
  id: string;
  tag: string;
  weight: number;
  price: number;
  sale?: { date: string; weight: number; amount: number; buyer?: string };
}

/** Correct one goat: ID, purchase weight and price, and its sale if sold. Closes itself once saved. */
export function GoatEditForm({ goat, today, minDate, onDone }: { goat: EditableGoat; today: string; minDate: string; onDone: () => void }) {
  const id = useId();
  const [state, action] = useActionState<ActionState, FormData>(updateGoat, {});

  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);

  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={`${id}-${name}`} className="label">
        {label}
      </label>
      <input id={`${id}-${name}`} name={name} className="input" autoComplete="off" {...props} />
    </div>
  );

  return (
    <form action={action} aria-label={`Edit ${goat.tag}`} className="flex flex-col gap-4 rounded-xl border-2 border-brand bg-surface p-4">
      <input type="hidden" name="goatId" value={goat.id} />
      <input type="hidden" name="sold" value={goat.sale ? "yes" : "no"} />
      <div className="grid gap-3 sm:grid-cols-3">
        {field("tag", "Goat ID", { defaultValue: goat.tag, required: true, maxLength: 20 })}
        {field("weight", "Weight (kg)", { defaultValue: goat.weight, required: true, inputMode: "decimal" })}
        {field("price", "Purchase price (₹)", { defaultValue: goat.price, required: true, inputMode: "numeric" })}
      </div>
      {goat.sale ? (
        <div className="grid gap-3 sm:grid-cols-4">
          {field("date", "Sale date", { type: "date", defaultValue: goat.sale.date, min: minDate, max: today, required: true })}
          {field("saleWeight", "Weight at sale (kg)", { defaultValue: goat.sale.weight, required: true, inputMode: "decimal" })}
          {field("saleAmount", "Sale amount (₹)", { defaultValue: goat.sale.amount, required: true, inputMode: "numeric" })}
          {field("buyer", "Sold to (optional)", { defaultValue: goat.sale.buyer ?? "", maxLength: 80 })}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2.5">
        <SubmitButton className="btn-primary btn-sm" pendingText="Saving…">
          Save changes
        </SubmitButton>
        <button type="button" className="btn-secondary btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
      <Notice state={state.ok ? {} : state} />
    </form>
  );
}

/** "Edit batch" button that opens a form for the batch's name, purchase date and seller. */
export function BatchEditor({ batch, today }: { batch: { id: string; name: string; purchaseDate: string; seller?: string }; today: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const result = await updateGoatBatch(prev, fd);
    if (result.ok) setOpen(false);
    return result;
  }, {});

  if (!open) {
    return (
      <div className="flex flex-col items-end gap-2">
        <button type="button" onClick={() => setOpen(true)} aria-label={`Edit ${batch.name}`} title={`Edit ${batch.name}`} className={`${ICON_BUTTON} text-brand`}>
          <PencilIcon />
        </button>
        {state.ok ? <Notice state={state} /> : null}
      </div>
    );
  }

  return (
    <form action={action} aria-label={`Edit ${batch.name}`} className="flex w-full flex-col gap-4 rounded-xl border-2 border-brand p-4">
      <input type="hidden" name="batchId" value={batch.id} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className="label">
            Batch name
          </label>
          <input id={`${id}-name`} name="batchName" defaultValue={batch.name} required maxLength={40} className="input" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-date`} className="label">
            Purchase date
          </label>
          <input id={`${id}-date`} name="date" type="date" defaultValue={batch.purchaseDate} max={today} required className="input" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-seller`} className="label">
            Bought from <span className="font-normal text-muted">(optional)</span>
          </label>
          <input id={`${id}-seller`} name="seller" defaultValue={batch.seller ?? ""} maxLength={80} className="input" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <SubmitButton className="btn-primary btn-sm" pendingText="Saving…">
          Save changes
        </SubmitButton>
        <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      <Notice state={state} />
    </form>
  );
}
