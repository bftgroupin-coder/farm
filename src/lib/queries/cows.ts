import { queryOptions } from "@tanstack/react-query";
import type { PillTone } from "@/components/ui";
import type { DisplayStatus } from "@/lib/farm";
import { getJson } from "./api";

/** The herd list's query contract (server hands it over; the browser filters it and refreshes it). */

/** One row of the herd list, worked out on the server. */
export interface HerdRow {
  id: string;
  tag: string;
  name: string;
  breed: string;
  shed: string;
  /** "3 yrs", "8 mo". */
  age: string;
  status: DisplayStatus;
  /** A calf still to deal with (pregnant, born, offered). */
  calf: { label: string; tone: PillTone } | null;
  /** "14.1 L" or "—". */
  milk: string;
  price: number | null;
}

export interface HerdView {
  rows: HerdRow[];
  sheds: string[];
  milking: number;
  dry: number;
}

export const cowQueries = {
  all: ["cows"] as const,
  herd: () =>
    queryOptions({
      queryKey: ["cows", "herd"] as const,
      queryFn: () => getJson<HerdView>("/api/cows"),
    }),
};

/** The health filters offered above the list. */
export const STATUS_FILTERS = ["Healthy", "Under treatment", "Sick", "Vaccine due", "Dry", "Heifer"] as const satisfies readonly DisplayStatus[];

/** Search by tag or name, and filter by status and shed. */
export function filterHerd(rows: HerdRow[], { q, status, shed }: { q: string; status: string; shed: string }): HerdRow[] {
  const needle = q.trim().toLowerCase();
  return rows.filter(
    (r) => (!needle || r.tag.toLowerCase().includes(needle) || r.name.toLowerCase().includes(needle)) && (!status || r.status === status) && (!shed || r.shed === shed),
  );
}
