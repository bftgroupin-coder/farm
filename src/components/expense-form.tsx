"use client";

import { useQueryClient } from "@tanstack/react-query";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { addExpense, updateExpense } from "@/app/actions/expenses";
import { expenseQueries, sortExpenses, type ExpenseMonth, type ExpenseRow } from "@/lib/queries/expenses";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { EXPENSE_SECTION_LABEL, EXPENSE_SECTIONS, type Expense, type ExpenseSection } from "@/lib/types";
import { ShallowLink } from "./shallow-link";

const OTHER = "Other";

/**
 * Add an expense, or edit one picked from the list. Submits without React's
 * automatic form reset, so a rejected entry keeps what was typed; a saved
 * new expense clears the form for the next one.
 *
 * The list updates the moment Save is pressed (an optimistic row in the
 * TanStack Query cache); the server's answer then replaces it, or a refused
 * entry is taken back out.
 */
export function ExpenseForm({
  expense,
  categories,
  today,
  returnTo,
  userName,
}: {
  expense?: Expense;
  categories: string[];
  today: string;
  returnTo: string;
  /** Shown as "Added by" on the optimistic row. */
  userName: string;
}) {
  const editing = !!expense;
  const [state, formAction, saving] = useActionState(editing ? updateExpense : addExpense, {});
  // Shrinking a bill photo before it goes up takes a moment too.
  const [shrinking, setShrinking] = useState(false);
  const pending = saving || shrinking;
  const formRef = useRef<HTMLFormElement>(null);
  const queryClient = useQueryClient();

  // Whatever the server said, refetch: a saved entry gets its real id and bill,
  // a refused one disappears from the list again.
  useEffect(() => {
    if (state.ok !== undefined) void queryClient.invalidateQueries({ queryKey: expenseQueries.all });
  }, [state, queryClient]);

  /** Put the entry in the cached list straight away. */
  function showOptimistic(fd: FormData) {
    const date = String(fd.get("date") ?? "");
    const amount = Number(fd.get("amount"));
    const description = String(fd.get("description") ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || !(amount >= 1) || !description) return; // The server will refuse it.
    const typed = String(fd.get("newCategory") ?? "").trim();
    const picked = String(fd.get("category") ?? OTHER);
    const bill = fd.get("bill");
    const before = expense as ExpenseRow | undefined;
    const row: ExpenseRow = {
      ...before,
      id: before?.id ?? `optimistic-${Date.now()}`,
      addedBy: before?.addedBy ?? "",
      addedByName: before?.addedByName ?? userName,
      date,
      amount,
      description,
      category: picked === OTHER && typed ? typed : picked,
      section: String(fd.get("section") ?? "farm") as ExpenseSection,
      addedAt: before?.addedAt ?? new Date().toISOString(),
      ...(bill instanceof File && bill.size > 0 ? { bill: { file: "", name: bill.name, type: bill.type } } : {}),
    };
    // Take it out of every cached month (an edit may move it), then add it to its own.
    for (const [key, data] of queryClient.getQueriesData<ExpenseMonth>({ queryKey: expenseQueries.all })) {
      if (!data) continue;
      const rows = data.rows.filter((e) => e.id !== row.id);
      queryClient.setQueryData<ExpenseMonth>(key, { ...data, rows: data.month === date.slice(0, 7) ? sortExpenses([row, ...rows]) : rows });
    }
  }

  // "Other" always last; an edited expense keeps its category even if it left the list.
  const options = [...categories.filter((c) => c !== OTHER), ...(expense && expense.category !== OTHER && !categories.includes(expense.category) ? [expense.category] : []), OTHER];
  const initialCategory = expense?.category ?? options[0]!;
  const [category, setCategory] = useState(initialCategory);

  useEffect(() => {
    if (state.ok && !editing) formRef.current?.reset();
  }, [state, editing]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    const bill = fd.get("bill");
    if (bill instanceof File && bill.size > 0) {
      setShrinking(true);
      fd.set("bill", await shrinkPhoto(bill));
      setShrinking(false);
    }
    showOptimistic(fd);
    startTransition(() => formAction(fd));
  }

  const billLabel = !editing ? "Bill / receipt" : expense.bill ? "Bill / receipt (attached — choose a file to replace it)" : "Bill / receipt (pending — attach now)";

  return (
    <form ref={formRef} onSubmit={submit} onReset={() => setCategory(initialCategory)} aria-label={editing ? "Edit expense" : "Add expense"} className="flex flex-1 flex-col gap-3.5">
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
          <select id="e-category" name="category" value={category} onChange={(e) => setCategory(e.target.value)} className="input">
            {options.map((c) => (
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

      {category === OTHER ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="e-new-category" className="label">
            New category <span className="font-normal text-muted">(optional)</span>
          </label>
          <input id="e-new-category" name="newCategory" maxLength={60} placeholder="e.g. Diesel" aria-describedby="e-new-category-hint" className="input" />
          <p id="e-new-category-hint" className="text-xs text-muted">
            Type a name to add it to the Category list for next time. Leave it empty to save as Other.
          </p>
        </div>
      ) : null}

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
          <ShallowLink href={returnTo} className="btn-secondary min-h-12 flex-1 no-underline">
            Cancel
          </ShallowLink>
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
