"use client";

import { Fragment, useActionState, useId, useState, type MouseEvent } from "react";
import { deleteSalaryPayment, updateSalaryPayment } from "@/app/actions/salary";
import { formatDate } from "@/lib/dates";
import { rupees } from "@/lib/format";
import { PAYMENT_MODES, PAYMENT_TYPES, type ActionState, type PaymentType, type SalaryPayment } from "@/lib/types";
import { SubmitButton } from "./action-form";
import { ICON_BUTTON, PencilIcon, Pill, RowActions, type PillTone } from "./ui";

const TYPE_TONE: Record<PaymentType, PillTone> = { Salary: "ok", Advance: "warn", Bonus: "info" };
const OWN_CLICK = "a, button, input, select, textarea, label, summary, details, form";

/**
 * The payment history rows. Edit (or a click on the row) opens the payment
 * in a form under its row; saving corrects the payment and its Staff wages
 * expense together. Undo deletes both.
 */
export function PaymentRows({ payments, names, today }: { payments: SalaryPayment[]; names: Record<string, string>; today: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const toggle = (id: string) => setEditing((cur) => (cur === id ? null : id));

  return payments.map((p) => {
    const who = names[p.staffId] ?? "Former staff";
    const open = editing === p.id;
    const fromRow = (e: MouseEvent<HTMLTableRowElement>) => {
      if ((e.target as HTMLElement).closest(OWN_CLICK) || window.getSelection()?.toString()) return;
      toggle(p.id);
    };
    return (
      <Fragment key={p.id}>
        <tr onClick={fromRow} aria-current={open ? "true" : undefined} className={`cursor-pointer border-t border-line-soft transition-colors ${open ? "bg-[#eef6ec]" : "hover:bg-subtle"}`}>
          <td className="td whitespace-nowrap text-muted">{formatDate(p.date)}</td>
          <td className="td font-semibold whitespace-nowrap">{who}</td>
          <td className="td">
            <Pill tone={TYPE_TONE[p.type]}>{p.type}</Pill>
          </td>
          <td className="td whitespace-nowrap text-muted">{p.mode}</td>
          <td className="td text-muted">{p.note ?? ""}</td>
          <td className="td text-right font-semibold whitespace-nowrap tabular-nums">{rupees(p.amount)}</td>
          <td className="px-4 py-1 text-right">
            <RowActions>
              <button
                type="button"
                onClick={() => toggle(p.id)}
                aria-expanded={open}
                aria-label={`Edit ${p.type.toLowerCase()} of ${rupees(p.amount)} to ${who} on ${formatDate(p.date)}`}
                title="Edit"
                className={`${ICON_BUTTON} text-brand`}
              >
                <PencilIcon />
              </button>
              <form action={deleteSalaryPayment}>
                <input type="hidden" name="id" value={p.id} />
                <SubmitButton className="btn-secondary btn-sm" pendingText="Undoing…">
                  <span aria-hidden="true">Undo</span>
                  <span className="sr-only">
                    Undo {p.type.toLowerCase()} of {rupees(p.amount)} to {names[p.staffId] ?? "former staff"} on {formatDate(p.date)}
                  </span>
                </SubmitButton>
              </form>
            </RowActions>
          </td>
        </tr>
        {open ? (
          <tr>
            <td colSpan={7} className="px-6 pb-4">
              <PaymentEditForm payment={p} who={who} today={today} onDone={() => setEditing(null)} />
            </td>
          </tr>
        ) : null}
      </Fragment>
    );
  });
}

function PaymentEditForm({ payment: p, who, today, onDone }: { payment: SalaryPayment; who: string; today: string; onDone: () => void }) {
  const id = useId();
  const [state, action] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const result = await updateSalaryPayment(prev, fd);
    if (result.ok) onDone();
    return result;
  }, {});

  return (
    <form action={action} aria-label={`Edit payment to ${who}`} className="flex flex-col gap-3 rounded-xl border-2 border-brand p-4">
      <input type="hidden" name="id" value={p.id} />
      <div className="grid gap-3 sm:grid-cols-5">
        <Field id={`${id}-date`} label="Date">
          <input id={`${id}-date`} name="date" type="date" required max={today} defaultValue={p.date} className="input" />
        </Field>
        <Field id={`${id}-type`} label="Type">
          <select id={`${id}-type`} name="type" defaultValue={p.type} className="input">
            {PAYMENT_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-mode`} label="Paid by">
          <select id={`${id}-mode`} name="mode" defaultValue={p.mode} className="input">
            {PAYMENT_MODES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-amount`} label="Amount (₹)">
          <input id={`${id}-amount`} name="amount" type="number" required min={1} step="any" inputMode="numeric" defaultValue={p.amount} className="input" />
        </Field>
        <Field id={`${id}-note`} label="Note (optional)">
          <input id={`${id}-note`} name="note" maxLength={160} defaultValue={p.note ?? ""} className="input" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <SubmitButton className="btn-primary btn-sm" pendingText="Saving…">
          Save changes
        </SubmitButton>
        <button type="button" className="btn-secondary btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
      {state.error ? (
        <p aria-live="polite" className="rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad-fg">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}
