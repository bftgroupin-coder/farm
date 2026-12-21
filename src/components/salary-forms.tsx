"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { addStaffMember, recordSalaryPayment, removeStaffMember, setStaffDays, updateStaffMember } from "@/app/actions/salary";
import { rupees } from "@/lib/format";
import { PAYMENT_MODES, PAYMENT_TYPES, type ActionState, type PaymentType, type StaffMember } from "@/lib/types";
import { DeleteSummary } from "./ui";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

/** useActionState without React's automatic form reset, so a rejected entry keeps what was typed. */
function useForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, {});
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }
  return { state, submit, pending };
}

function Message({ state, showOk = true }: { state: ActionState; showOk?: boolean }) {
  return (
    <p aria-live="polite" className="text-sm empty:hidden">
      {state.error ? (
        <span className="block rounded-lg bg-bad-bg px-3 py-2 text-bad-fg">{state.error}</span>
      ) : showOk && state.ok && state.message ? (
        <span className="block rounded-lg bg-ok-bg px-3 py-2 text-ok-fg">{state.message}</span>
      ) : null}
    </p>
  );
}

/** Add someone to the payroll, or change their details. */
export function StaffForm({ member, returnTo }: { member?: StaffMember; returnTo: string }) {
  const editing = !!member;
  const { state, submit, pending } = useForm(editing ? updateStaffMember : addStaffMember);
  return (
    <>
      <form onSubmit={submit} aria-label={editing ? `Edit ${member.name}` : "Add staff"} className="flex flex-col gap-3.5">
        {member ? <input type="hidden" name="id" value={member.id} /> : null}
        <input type="hidden" name="returnTo" value={returnTo} />
        <h2 className="text-xl font-semibold">{editing ? `Edit ${member.name}` : "Add staff"}</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
          <Field label="Name" htmlFor="s-name">
            <input id="s-name" name="name" required maxLength={60} autoFocus defaultValue={member?.name ?? ""} className="input" />
          </Field>
          <Field label="Job (optional)" htmlFor="s-job">
            <input id="s-job" name="job" maxLength={60} placeholder="e.g. Milking & milk supply" defaultValue={member?.job ?? ""} className="input" />
          </Field>
          <Field label="Monthly salary (₹)" htmlFor="s-salary">
            <input id="s-salary" name="salary" type="number" required min={0} step="any" inputMode="numeric" defaultValue={member?.salary ?? ""} className="input" />
          </Field>
        </div>
        {editing ? (
          <label className="flex min-h-11 items-center gap-2.5 text-sm">
            <input type="checkbox" name="left" defaultChecked={!member.active} className="size-4 accent-brand" />
            Has left the farm (hidden from months they weren&rsquo;t paid in)
          </label>
        ) : null}
        <Message state={state} showOk={false} />
        <div className="flex flex-wrap gap-2.5">
          <Link href={returnTo} scroll={false} className="btn-secondary min-h-11">
            Cancel
          </Link>
          <button type="submit" disabled={pending} className="btn-primary min-h-11">
            {pending ? "Saving…" : editing ? "Save details" : "Add to payroll"}
          </button>
        </div>
      </form>
      {member ? <RemoveStaff member={member} returnTo={returnTo} /> : null}
    </>
  );
}

/** Remove someone added by mistake. Refused while they have payments. */
function RemoveStaff({ member, returnTo }: { member: StaffMember; returnTo: string }) {
  const { state, submit, pending } = useForm(removeStaffMember);
  return (
    <details className="border-t border-line-soft pt-3 text-sm">
      <DeleteSummary label={`Remove ${member.name}`} />
      <form onSubmit={submit} aria-label={`Remove ${member.name}`} className="mt-2.5 flex flex-col items-start gap-2.5">
        <input type="hidden" name="id" value={member.id} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <p className="text-[13px] text-muted">
          Remove {member.name} from the payroll? Only for someone added by mistake. If they have left, tick &ldquo;Has left the farm&rdquo; instead so their payments stay in the records.
        </p>
        <Message state={state} />
        <button type="submit" disabled={pending} className="btn-danger btn-sm min-h-11">
          {pending ? "Removing…" : `Yes, remove ${member.name}`}
        </button>
      </form>
    </details>
  );
}

/** "18 of 19 days" with an inline editor for the owner's count. */
export function DaysCell({ staffId, name, month, days, max, entered }: { staffId: string; name: string; month: string; days: number; max: number; entered: boolean }) {
  const [open, setOpen] = useState(false);
  const { state, submit, pending } = useForm(setStaffDays);
  const seen = useRef(state);

  useEffect(() => {
    if (state !== seen.current && state.ok) setOpen(false);
    seen.current = state;
  }, [state]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Days present for ${name}: ${days} of ${max}. Change`}
        className="group inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-2 text-left hover:bg-subtle"
      >
        <span className="tabular-nums">
          <span className="font-semibold">{days}</span> <span className="text-muted">of {max} days</span>
        </span>
        {!entered ? <span className="text-xs text-muted">(default)</span> : null}
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted group-hover:text-brand">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <input type="hidden" name="staffId" value={staffId} />
      <input type="hidden" name="month" value={month} />
      <div className="flex items-center gap-1.5">
        <input
          name="days"
          type="number"
          required
          min={0}
          max={max}
          step={1}
          autoFocus
          defaultValue={days}
          aria-label={`Days present for ${name}, out of ${max}`}
          className="input min-h-10 w-20"
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        />
        <button type="submit" disabled={pending} className="btn-primary btn-sm">
          {pending ? "…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn-secondary btn-sm">
          Cancel
        </button>
      </div>
      <Message state={state} showOk={false} />
    </form>
  );
}

export interface PayeeOption {
  id: string;
  name: string;
  balance: number;
}

const TYPE_HINT: Record<PaymentType, string> = {
  Advance: "Comes off this month's salary.",
  Salary: "Leave the amount empty to pay what's left.",
  Bonus: "Extra: doesn't change the balance.",
};

/** Record an advance, salary or bonus. Each payment also shows in Expenses as "Staff wages". */
export function PaymentForm({ staff, date, today }: { staff: PayeeOption[]; date: string; today: string }) {
  const { state, submit, pending } = useForm(recordSalaryPayment);
  const formRef = useRef<HTMLFormElement>(null);
  const [type, setType] = useState<PaymentType>("Advance");
  const [staffId, setStaffId] = useState(staff[0]?.id ?? "");
  const seen = useRef(state);

  useEffect(() => {
    if (state !== seen.current && state.ok) {
      const amount = formRef.current?.elements.namedItem("amount");
      const note = formRef.current?.elements.namedItem("note");
      if (amount instanceof HTMLInputElement) amount.value = "";
      if (note instanceof HTMLInputElement) note.value = "";
    }
    seen.current = state;
  }, [state]);

  const payee = staff.find((s) => s.id === staffId);
  const placeholder = type === "Salary" && payee ? `${rupees(payee.balance)} left` : "0";

  if (!staff.length) return <p className="text-sm text-muted">Add staff to record payments.</p>;

  return (
    <form ref={formRef} onSubmit={submit} aria-label="Record payment" className="flex flex-col gap-3.5">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="label mb-1.5">Type</legend>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-subtle p-1">
          {PAYMENT_TYPES.map((t) => (
            <label
              key={t}
              className="flex min-h-10 cursor-pointer items-center justify-center rounded-lg text-sm font-medium text-muted has-checked:bg-surface has-checked:text-ink has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-brand"
            >
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
              {t}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">{TYPE_HINT[type]}</p>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Staff" htmlFor="p-staff" className="col-span-2">
          <select id="p-staff" name="staffId" value={staffId} onChange={(e) => setStaffId(e.target.value)} className="input">
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Amount (₹)" htmlFor="p-amount">
          <input id="p-amount" name="amount" type="number" required={type !== "Salary"} min={1} step="any" inputMode="numeric" placeholder={placeholder} className="input" />
        </Field>
        <Field label="Date" htmlFor="p-date">
          <input id="p-date" name="date" type="date" required max={today} defaultValue={date} className="input" />
        </Field>
        <Field label="Paid by" htmlFor="p-mode">
          <select id="p-mode" name="mode" defaultValue="Cash" className="input">
            {PAYMENT_MODES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="Note (optional)" htmlFor="p-note">
          <input id="p-note" name="note" maxLength={160} placeholder="e.g. festival" className="input" />
        </Field>
      </div>

      <Message state={state} />
      <button type="submit" disabled={pending} className="btn-primary min-h-12">
        {pending ? "Saving…" : `Save ${type.toLowerCase()}`}
      </button>
    </form>
  );
}

function Field({ label, htmlFor, children, className = "" }: { label: string; htmlFor: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}
