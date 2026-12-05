"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import { addExpense, updateExpense } from "@/app/actions/expenses";
import { EXPENSE_CATEGORIES, EXPENSE_SECTION_LABEL, EXPENSE_SECTIONS, type Expense } from "@/lib/types";

/**
 * Add an expense, or edit one picked from the list. Submits without React's
 * automatic form reset, so a rejected entry keeps what was typed; a saved
 * new expense clears the form for the next one.
 */
export function ExpenseForm({ expense, today, returnTo }: { expense?: Expense; today: string; returnTo: string }) {
  const editing = !!expense;
  const [state, formAction, pending] = useActionState(editing ? updateExpense : addExpense, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok && !editing) formRef.current?.reset();
  }, [state, editing]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  const billLabel = !editing ? "Bill / receipt" : expense.bill ? "Bill / receipt (attached — choose a file to replace it)" : "Bill / receipt (pending — attach now)";

  return (
    <form ref={formRef} onSubmit={submit} aria-label={editing ? "Edit expense" : "Add expense"} className="flex flex-1 flex-col gap-3.5">
      {expense ? <input type="hidden" name="id" value={expense.id} /> : null}
      <input type="hidden" name="returnTo" value={returnTo} />

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{editing ? "Edit expense" : "Add expense"}</h2>
        {editing ? <span className="rounded-full bg-warn-bg px-2.5 py-1 text-xs font-semibold text-warn-fg">Editing</span> : null}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" htmlFor="e-date">
          <input id="e-date" name="date" type="date" required max={today} defaultValue={expense?.date ?? today} className="input" />
        </Field>
        <Field label="Amount (₹)" htmlFor="e-amount">
          <input id="e-amount" name="amount" type="number" required min={1} step="any" placeholder="0" defaultValue={expense?.amount ?? ""} className="input" />
        </Field>
        <Field label="Category" htmlFor="e-category">
          <select id="e-category" name="category" defaultValue={expense?.category ?? EXPENSE_CATEGORIES[0]} className="input">
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="For" htmlFor="e-section">
          <select id="e-section" name="section" defaultValue={expense?.section ?? "farm"} aria-describedby="e-section-hint" className="input">
            {EXPENSE_SECTIONS.map((s) => (
              <option key={s} value={s}>
                {EXPENSE_SECTION_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p id="e-section-hint" className="-mt-1.5 text-xs text-muted">
        Used in Profit &amp; Loss. Whole-farm costs are shared across milk, cows and goats.
      </p>

      <Field label="Description" htmlFor="e-description">
        <input id="e-description" name="description" required maxLength={160} placeholder="e.g. 20 bags cattle feed" defaultValue={expense?.description ?? ""} className="input" />
      </Field>
      <Field label={billLabel} htmlFor="e-bill">
        <input
          id="e-bill"
          name="bill"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
          className="min-h-11 w-full rounded-[10px] border border-dashed border-[#a9b3a2] bg-subtle px-3 py-2.5 text-sm"
        />
      </Field>

      <p aria-live="polite" className="text-sm empty:hidden">
        {state.error ? (
          <span className="block rounded-lg bg-bad-bg px-3 py-2 text-bad-fg">{state.error}</span>
        ) : state.ok && state.message && !editing ? (
          <span className="block rounded-lg bg-ok-bg px-3 py-2 text-ok-fg">{state.message}</span>
        ) : null}
      </p>

      <div className="mt-auto flex gap-2.5">
        {editing ? (
          <Link href={returnTo} scroll={false} className="btn-secondary min-h-12 flex-1">
            Cancel
          </Link>
        ) : null}
        <button type="submit" disabled={pending} className="btn-primary min-h-12 flex-[2]">
          {pending ? "Saving…" : editing ? "Update expense" : "Save expense"}
        </button>
      </div>
    </form>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}
