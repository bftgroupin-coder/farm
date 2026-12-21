"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { removeCow } from "@/app/actions/cows";
import { rupees } from "@/lib/format";
import { cowQueries, filterHerd, STATUS_FILTERS, type HerdRow, type HerdView as HerdData } from "@/lib/queries/cows";
import { SubmitButton } from "./action-form";
import { CowFilters, type HerdFilters } from "./cow-filters";
import { ClickableRow } from "./row-link";
import { DeleteSummary, Empty, Pill, RowAction, StatusPill } from "./ui";

/** How long typing pauses before the search goes into the URL. */
const URL_DELAY_MS = 350;

/**
 * The herd list. The server hands the whole herd over once; search and the
 * filters then work on it in the browser as you type, and the URL follows
 * (replaceState, so Back still leaves the page).
 */
export function HerdView() {
  const params = useSearchParams();
  const { data } = useQuery(cowQueries.herd());

  const [filters, setFilters] = useState<HerdFilters>(() => {
    const status = params.get("status") ?? "";
    return {
      q: (params.get("q") ?? "").trim(),
      status: (STATUS_FILTERS as readonly string[]).includes(status) ? status : "",
      shed: params.get("shed") ?? "",
    };
  });
  // Typing stays smooth on a long herd: the table catches up a frame later.
  const shownFilters = useDeferredValue(filters);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(next: HerdFilters) {
    const typing = next.q !== filters.q && next.status === filters.status && next.shed === filters.shed;
    setFilters(next);
    const write = () => {
      const q = new URLSearchParams();
      if (next.q.trim()) q.set("q", next.q.trim());
      if (next.status) q.set("status", next.status);
      if (next.shed) q.set("shed", next.shed);
      window.history.replaceState(null, "", `/cows${q.size ? `?${q}` : ""}`);
    };
    clearTimeout(timer.current);
    if (typing) timer.current = setTimeout(write, URL_DELAY_MS);
    else write();
  }

  if (!data) return null;
  const { rows, sheds, milking, dry } = data;
  const shown = filterHerd(rows, shownFilters);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">
            {rows.length} {rows.length === 1 ? "cow" : "cows"} · {milking} milking · {dry} dry
          </span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Cows</h1>
        </div>
        <Link href="/cows/new" className="btn-primary">
          Add cow
        </Link>
      </header>

      <CowFilters value={filters} onChange={change} statuses={STATUS_FILTERS} sheds={sheds} />

      <section aria-label="Herd list" className="card relative min-w-0 overflow-x-auto">
        {shown.length ? (
          <table className="w-full border-collapse whitespace-nowrap text-sm [&_td]:px-3 [&_th]:px-3 [&_tr>*:first-child]:pl-5 [&_tr>*:last-child]:pr-5">
            <thead>
              <tr className="bg-subtle">
                <th scope="col" className="th">Tag</th>
                <th scope="col" className="th">Name</th>
                <th scope="col" className="th">Breed</th>
                <th scope="col" className="th">Age</th>
                <th scope="col" className="th">Status</th>
                <th scope="col" className="th">Avg milk / day</th>
                <th scope="col" className="th text-right">Price</th>
                <th scope="col" className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((cow) => (
                <ClickableRow key={cow.id} href={`/cows/${cow.id}`} scroll className="border-t border-line-soft bg-surface">
                  <td className="td font-semibold">{cow.tag}</td>
                  <td className="td">{cow.name}</td>
                  <td className="td text-muted">{cow.breed}</td>
                  <td className="td text-muted">{cow.age}</td>
                  <td className="td">
                    <span className="flex flex-col items-start gap-1">
                      <StatusPill status={cow.status} />
                      {cow.calf ? <Pill tone={cow.calf.tone}>{cow.calf.label}</Pill> : null}
                    </span>
                  </td>
                  <td className="td tabular-nums">{cow.milk}</td>
                  <td className={`td whitespace-nowrap text-right tabular-nums ${cow.price != null ? "font-semibold" : "italic text-muted"}`}>
                    {cow.price != null ? rupees(cow.price) : "Not set"}
                  </td>
                  <td className="py-2 text-right">
                    <div className="flex items-start justify-end gap-2">
                      <RowAction kind="view" href={`/cows/${cow.id}`} label={`View ${cow.name}`} scroll />
                      <RowAction kind="edit" href={`/cows/${cow.id}/edit`} label={`Edit ${cow.name} (${cow.tag})`} scroll />
                      <DeleteCowRow cow={cow} />
                    </div>
                  </td>
                </ClickableRow>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-5">
            <Empty>No cows match these filters.</Empty>
          </div>
        )}
      </section>
    </>
  );
}

/** Delete a cow from her row, after a confirm step. She leaves the list at once; the server then sends the fresh one. */
function DeleteCowRow({ cow }: { cow: HerdRow }) {
  const queryClient = useQueryClient();
  return (
    <details className="flex flex-col items-end">
      <DeleteSummary label={`Delete ${cow.name} (${cow.tag})`} />
      <form
        action={removeCow}
        onSubmit={() => queryClient.setQueryData<HerdData>(cowQueries.herd().queryKey, (d) => d && { ...d, rows: d.rows.filter((r) => r.id !== cow.id) })}
        className="mt-2 flex w-60 flex-col items-end gap-2 text-left text-[13px] whitespace-normal"
      >
        <input type="hidden" name="cowId" value={cow.id} />
        <span className="text-muted">
          Delete {cow.name} ({cow.tag}) with all her health records and vaccinations? Only for a cow entered by mistake or no longer on the farm.
        </span>
        <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
          Yes, delete {cow.name}
        </SubmitButton>
      </form>
    </details>
  );
}
