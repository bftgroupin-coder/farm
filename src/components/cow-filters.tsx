"use client";

export interface HerdFilters {
  q: string;
  status: string;
  shed: string;
}

/**
 * Search and filters for the herd. The list filters as you type or pick; the
 * values are also kept in the URL (?q=&status=&shed=) so a filtered list can
 * be shared or bookmarked. Without JavaScript the form still submits to /cows.
 */
export function CowFilters({
  value,
  onChange,
  statuses,
  sheds,
}: {
  value: HerdFilters;
  onChange: (next: HerdFilters) => void;
  statuses: readonly string[];
  sheds: string[];
}) {
  const set = (patch: Partial<HerdFilters>) => onChange({ ...value, ...patch });

  return (
    <form action="/cows" onSubmit={(e) => e.preventDefault()} className="flex flex-wrap items-end gap-3" aria-label="Filter herd">
      <div className="flex flex-[2_1_260px] flex-col gap-1.5">
        <label htmlFor="cow-search" className="label">
          Search
        </label>
        <input id="cow-search" name="q" type="search" value={value.q} placeholder="Tag number or name" className="input" onChange={(e) => set({ q: e.target.value })} />
      </div>
      <div className="flex flex-[1_1_180px] flex-col gap-1.5">
        <label htmlFor="cow-status" className="label">
          Health status
        </label>
        <select id="cow-status" name="status" value={value.status} onChange={(e) => set({ status: e.target.value })} className="input">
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
        <select id="cow-shed" name="shed" value={value.shed} onChange={(e) => set({ shed: e.target.value })} className="input">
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
      {value.q || value.status || value.shed ? (
        <button type="button" className="btn-secondary" onClick={() => onChange({ q: "", status: "", shed: "" })}>
          Clear filters
        </button>
      ) : null}
    </form>
  );
}
