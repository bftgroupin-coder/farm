import Link from "next/link";
import { litres } from "@/lib/format";
import type { Cow } from "@/lib/types";

/** The "All cows" link at the top of a cow's own pages. */
export function BackToHerd({ href = "/cows", label = "All cows" }: { href?: string; label?: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold">
      <span aria-hidden="true">←</span>
      {label}
    </Link>
  );
}

/** Average milk a day, for a cow that is milking. */
export function milkText(cow: Cow) {
  return cow.lactation === "Milking" && cow.avgMilk != null ? litres(cow.avgMilk) : "—";
}

/** The herd's sheds, for the shed suggestions and filter, in natural order. */
export function shedNames(cows: Cow[]) {
  return [...new Set(cows.map((c) => c.shed).filter((s) => s && s !== "—"))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}
