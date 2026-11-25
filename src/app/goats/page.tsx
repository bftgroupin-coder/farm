import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { removeGoat, undoGoatSale } from "@/app/actions/goats";
import { GoatEntry, type GoatOnFarm } from "@/components/goat-entry";
import { Card, CardTitle, Empty, Kpi, PageHeader, PageSkeleton, Pill } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { daysBetween, formatDate, todayISO } from "@/lib/dates";
import { sum } from "@/lib/farm";
import { rupees } from "@/lib/format";
import { nextTag } from "@/lib/goats";
import type { Goat } from "@/lib/types";

export const metadata: Metadata = { title: "Goats" };

const FILTERS = [
  { id: "all", label: "All" },
  { id: "farm", label: "On farm" },
  { id: "sold", label: "Sold" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

export default function GoatsPage({ searchParams }: PageProps<"/goats">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Livestock" title="Goats" />
      <Suspense fallback={<PageSkeleton />}>
        <GoatRegister searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function GoatRegister({ searchParams }: { searchParams: PageProps<"/goats">["searchParams"] }) {
  await requireAuthority();
  const [db, params] = await Promise.all([readDb(), searchParams]);
  const today = todayISO();
  const filter: Filter = params.show === "farm" || params.show === "sold" ? params.show : "all";

  const goats = [...db.goats].sort((a, b) => a.tag.localeCompare(b.tag, "en", { numeric: true }));
  const onFarm = goats.filter((g) => !g.sale);
  const sold = goats.filter((g) => g.sale);
  const soldProfit = sum(sold.map((g) => g.sale!.amount - g.purchasePrice));
  const shown = filter === "farm" ? onFarm : filter === "sold" ? sold : goats;

  const forEntry: GoatOnFarm[] = onFarm.map((g) => ({ tag: g.tag, weight: g.purchaseWeight, price: g.purchasePrice, date: g.purchaseDate }));

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Kpi label="On the farm" value={String(onFarm.length)} sub={`${round1(sum(onFarm.map((g) => g.purchaseWeight)))} kg when bought`} />
        <Kpi label="Money in current goats" value={rupees(sum(onFarm.map((g) => g.purchasePrice)))} sub="Purchase cost of goats not yet sold" />
        <Kpi label="Sold" value={String(sold.length)} sub={`${rupees(sum(sold.map((g) => g.sale!.amount)))} received`} />
        <Kpi
          label="Profit on sold goats"
          value={signedRupees(soldProfit)}
          sub={sold.length ? `${signedRupees(soldProfit / sold.length)} per goat, before feed costs` : "No sales yet"}
          tone={soldProfit < 0 ? "warn" : undefined}
        />
      </div>

      <GoatEntry suggestedTag={nextTag(goats.map((g) => g.tag))} existingTags={goats.map((g) => g.tag)} onFarm={forEntry} today={today} />

      <Card className="flex flex-col gap-4 p-5 sm:p-6">
        <CardTitle
          action={
            <nav aria-label="Filter goats" className="flex gap-1">
              {FILTERS.map((f) => (
                <Link
                  key={f.id}
                  href={f.id === "all" ? "/goats" : `/goats?show=${f.id}`}
                  scroll={false}
                  aria-current={filter === f.id ? "page" : undefined}
                  className={`rounded-full px-3 py-1.5 font-semibold no-underline ${filter === f.id ? "bg-forest text-white hover:text-white" : "text-muted hover:bg-subtle hover:text-ink"}`}
                >
                  {f.label} ({f.id === "farm" ? onFarm.length : f.id === "sold" ? sold.length : goats.length})
                </Link>
              ))}
            </nav>
          }
        >
          Goat register
        </CardTitle>
        {shown.length === 0 ? (
          <Empty>{goats.length === 0 ? "No goats yet. Add your first purchase above." : "No goats in this list."}</Empty>
        ) : (
          <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className="th pl-5 sm:pl-6">Goat ID</th>
                  <th className="th">Bought</th>
                  <th className="th text-right">Weight</th>
                  <th className="th text-right">Purchase price</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Weight at sale</th>
                  <th className="th text-right">Sale amount</th>
                  <th className="th text-right">Profit</th>
                  <th className="th pr-5 sm:pr-6">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {shown.map((g) => (
                  <GoatRow key={g.id} goat={g} today={today} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function GoatRow({ goat: g, today }: { goat: Goat; today: string }) {
  const profit = g.sale ? g.sale.amount - g.purchasePrice : null;
  const days = daysBetween(g.purchaseDate, g.sale?.date ?? today);
  return (
    <tr className="align-top">
      <td className="td pl-5 font-semibold sm:pl-6">{g.tag}</td>
      <td className="td whitespace-nowrap">
        {formatDate(g.purchaseDate, { day: "numeric", month: "short", year: "numeric" })}
        {g.seller ? <span className="block text-[13px] text-muted">{g.seller}</span> : null}
      </td>
      <td className="td text-right tabular-nums">{g.purchaseWeight} kg</td>
      <td className="td text-right tabular-nums">{rupees(g.purchasePrice)}</td>
      <td className="td whitespace-nowrap">
        {g.sale ? <Pill tone="neutral">Sold</Pill> : <Pill tone="ok">On farm</Pill>}
        <span className="block pt-1 text-[13px] text-muted">
          {g.sale ? `${formatDate(g.sale.date)} · after ${days} days` : `${days} days`}
        </span>
      </td>
      <td className="td text-right tabular-nums">
        {g.sale ? (
          <>
            {g.sale.weight} kg
            <span className="block text-[13px] text-muted">{signed(g.sale.weight - g.purchaseWeight)} kg</span>
          </>
        ) : (
          <span className="text-muted">—</span>
        )}
      </td>
      <td className="td text-right tabular-nums">
        {g.sale ? (
          <>
            {rupees(g.sale.amount)}
            {g.sale.buyer ? <span className="block text-[13px] text-muted">{g.sale.buyer}</span> : null}
          </>
        ) : (
          <span className="text-muted">—</span>
        )}
      </td>
      <td className={`td text-right font-semibold tabular-nums ${profit === null ? "" : profit >= 0 ? "text-ok-fg" : "text-bad-fg"}`}>
        {profit === null ? <span className="font-normal text-muted">—</span> : signedRupees(profit)}
      </td>
      <td className="td pr-5 text-right sm:pr-6">
        {/* Two-step so a stray tap can't undo a sale or delete a goat. */}
        <details className="group relative inline-block text-left">
          <summary className="btn-secondary btn-sm list-none [&::-webkit-details-marker]:hidden">{g.sale ? "Undo sale" : "Remove"}</summary>
          <form action={g.sale ? undoGoatSale : removeGoat} className="absolute right-0 z-10 mt-2 flex w-60 flex-col gap-2 rounded-xl border border-line bg-surface p-3 shadow-lg">
            <input type="hidden" name="goatId" value={g.id} />
            <p className="text-[13px] text-muted">{g.sale ? `Put ${g.tag} back on the farm and delete its sale?` : `Delete ${g.tag} from the register?`}</p>
            <button type="submit" className="btn-danger btn-sm">
              {g.sale ? "Yes, undo sale" : "Yes, delete"}
            </button>
          </form>
        </details>
      </td>
    </tr>
  );
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function signed(n: number) {
  const r = round1(n);
  return r > 0 ? `+${r}` : String(r);
}

function signedRupees(n: number) {
  return n < 0 ? `−${rupees(-n)}` : n > 0 ? `+${rupees(n)}` : rupees(0);
}
