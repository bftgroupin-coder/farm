"use client";

import Form from "next/form";
import { useRef } from "react";

/**
 * Search and filters for the herd. They live in the URL (?q=&status=&shed=),
 * so a filtered list can be shared or bookmarked. The selects apply on change;
 * the search box applies after a short pause in typing, or on Enter.
 */
export function CowFilters({
  q,
  status,
  shed,
  statuses,
  sheds,
  cow,
}: {
  q: string;
  status: string;
  shed: string;
  statuses: readonly string[];
  sheds: string[];
  cow?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const submit = () => formRef.current?.requestSubmit();

  return (
    <Form ref={formRef} action="/cows" scroll={false} replace className="flex flex-wrap items-end gap-3" aria-label="Filter herd">
      {cow ? <input type="hidden" name="cow" value={cow} /> : null}
      <div className="flex flex-[2_1_260px] flex-col gap-1.5">
        <label htmlFor="cow-search" className="label">
          Search
        </label>
        <input
          id="cow-search"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Tag number or name"
          className="input"
          onChange={() => {
            clearTimeout(timer.current);
            timer.current = setTimeout(submit, 350);
          }}
        />
      </div>
      <div className="flex flex-[1_1_180px] flex-col gap-1.5">
        <label htmlFor="cow-status" className="label">
          Health status
        </label>
        <select id="cow-status" name="status" defaultValue={status} onChange={submit} className="input">
          <option value="">All</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-[1_1_180px] flex-col gap-1.5">
        <label htmlFor="cow-shed" className="label">
          Shed
        </label>
        <select id="cow-shed" name="shed" defaultValue={shed} onChange={submit} className="input">
          <option value="">All sheds</option>
          {sheds.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <noscript>
        <button type="submit" className="btn-secondary">
          Apply
        </button>
      </noscript>
      {q || status || shed ? (
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            const form = formRef.current;
            if (!form) return;
            for (const name of ["q", "status", "shed"]) {
              (form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement).value = "";
            }
            submit();
          }}
        >
          Clear filters
        </button>
      ) : null}
    </Form>
  );
}
