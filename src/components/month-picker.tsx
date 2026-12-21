"use client";

import Form from "next/form";
import { useRef } from "react";

/** A month select that reloads the page for that month (?month=YYYY-MM), keeping the other params. */
export function MonthPicker({
  action,
  month,
  months,
  keep = {},
  onPick,
}: {
  action: string;
  month: string;
  months: { value: string; label: string }[];
  /** Other query params to carry over, e.g. the open tab. */
  keep?: Record<string, string | undefined>;
  /** Handle the change on this screen (e.g. from a query cache) instead of loading the page again. */
  onPick?: (month: string) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  if (onPick) {
    return (
      <form action={action} onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-1.5">
        <label htmlFor="month-picker" className="label">
          Month
        </label>
        <select id="month-picker" name="month" value={month} onChange={(e) => onPick(e.target.value)} className="input min-w-[180px]">
          {months.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </form>
    );
  }
  return (
    <Form ref={formRef} action={action} scroll={false} className="flex flex-col gap-1.5">
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <label htmlFor="month-picker" className="label">
        Month
      </label>
      <select id="month-picker" name="month" defaultValue={month} onChange={() => formRef.current?.requestSubmit()} className="input min-w-[180px]">
        {months.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="btn-secondary btn-sm mt-2">
          Show
        </button>
      </noscript>
    </Form>
  );
}
