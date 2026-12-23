"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { saveMilk } from "@/app/actions/milk";
import { milkQueries } from "@/lib/queries/milk";
import { MILK_SESSIONS } from "@/lib/types";

/**
 * Record a milking, a supply, or both for one date. Submits without React's
 * automatic form reset, so a rejected entry keeps what was typed; a saved
 * entry clears the form for the next one. Picking a buyer used before fills
 * in the rate they were last charged.
 */
export function MilkForm({
  today,
  date,
  session,
  buyers,
}: {
  today: string;
  /** The day the form starts on (the day picked in the table, else today). */
  date: string;
  /** The session most likely next for that day. */
  session: (typeof MILK_SESSIONS)[number];
  /** Past buyers, most recent first, with the rate last charged. */
  buyers: { name: string; rate: number }[];
}) {
  const [state, formAction, pending] = useActionState(saveMilk, {});
  const formRef = useRef<HTMLFormElement>(null);
  const rateRef = useRef<HTMLInputElement>(null);

  const queryClient = useQueryClient();

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      // Totals, the daily table and the day's entries all change.
      void queryClient.invalidateQueries({ queryKey: milkQueries.all });
    }
  }, [state, queryClient]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  function pickBuyer(name: string) {
    const known = buyers.find((b) => b.name.toLowerCase() === name.trim().toLowerCase());
    if (known && rateRef.current) rateRef.current.value = String(known.rate);
  }

  const first = buyers[0];

  return (
    <form ref={formRef} onSubmit={submit} aria-label="Record milk" className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Record milk</h2>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" htmlFor="m-date">
          <input id="m-date" name="date" type="date" required max={today} defaultValue={date} className="input" />
        </Field>
        <Field label="Session" htmlFor="m-session">
          <select id="m-session" name="session" defaultValue={session} className="input">
            {MILK_SESSIONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Litres collected" htmlFor="m-litres" className="col-span-2">
          <input id="m-litres" name="litres" type="number" min={0.1} step="any" inputMode="decimal" placeholder="0.0" className="input" />
        </Field>
        <Field label="Fat %" htmlFor="m-fat">
          <input id="m-fat" name="fat" type="number" min={0.1} max={15} step="any" inputMode="decimal" placeholder="e.g. 4.2" className="input" />
        </Field>
        <Field label="SNF %" htmlFor="m-snf">
          <input id="m-snf" name="snf" type="number" min={0.1} max={15} step="any" inputMode="decimal" placeholder="e.g. 8.5" className="input" />
        </Field>
      </div>

      <hr className="border-line-soft" />
      <h3 className="text-[15px] font-semibold">Supply</h3>

      <Field label="Supplied to" htmlFor="m-buyer">
        <input
          id="m-buyer"
          name="buyer"
          list="m-buyers"
          maxLength={80}
          defaultValue={first?.name ?? "Dairy collection centre"}
          onChange={(e) => pickBuyer(e.target.value)}
          autoComplete="off"
          className="input"
        />
        <datalist id="m-buyers">
          {buyers.map((b) => (
            <option key={b.name} value={b.name} />
          ))}
        </datalist>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Litres supplied" htmlFor="m-supplied">
          <input id="m-supplied" name="supplied" type="number" min={0.1} step="any" inputMode="decimal" placeholder="0.0" className="input" />
        </Field>
        <Field label="Rate per litre (₹)" htmlFor="m-rate">
          <input
            ref={rateRef}
            id="m-rate"
            name="rate"
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            placeholder="0"
            defaultValue={first?.rate ?? ""}
            className="input"
          />
        </Field>
      </div>
      <p className="-mt-1.5 text-xs text-muted">Fill in the milking, the supply, or both. Supply income counts in Profit &amp; Loss.</p>

      <p aria-live="polite" className="text-sm empty:hidden">
        {state.error ? (
          <span className="block rounded-lg bg-bad-bg px-3 py-2 text-bad-fg">{state.error}</span>
        ) : state.ok && state.message ? (
          <span className="block rounded-lg bg-ok-bg px-3 py-2 text-ok-fg">{state.message}</span>
        ) : null}
      </p>

      <button type="submit" disabled={pending} className="btn-primary min-h-12">
        {pending ? "Saving…" : "Save entry"}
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
