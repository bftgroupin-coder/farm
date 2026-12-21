import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { removeGoatBatch } from "@/app/actions/goats";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BatchGoats, type BatchGoat } from "@/components/batch-goats";
import { BatchEditor } from "@/components/goat-edit";
import { GoatPurchase } from "@/components/goat-entry";
import { Card, Empty, Kpi, PageSkeleton, Pill, type PillTone } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { listBatches, listGoats } from "@/lib/data/goats";
import { daysBetween, formatDate, todayISO } from "@/lib/dates";
import { sum } from "@/lib/farm";
import { rupees } from "@/lib/format";
import { nextTag } from "@/lib/goats";
import type { Goat, GoatBatch } from "@/lib/types";

export const metadata: Metadata = { title: "Goat batches" };

const longDate = (iso: string) => formatDate(iso, { day: "numeric", month: "short", year: "numeric" });

export default function GoatsPage({ searchParams }: PageProps<"/goats">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <GoatBatches searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

interface BatchSummary extends GoatBatch {
  goats: Goat[];
  sold: Goat[];
  left: number;
  kg: number;
  cost: number;
  revenue: number;
  profit: number;
  status: "On farm" | "Selling" | "Fully sold";
}

const STATUS_TONE: Record<BatchSummary["status"], PillTone> = { "On farm": "ok", Selling: "info", "Fully sold": "neutral" };

function summarise(batch: GoatBatch, goats: Goat[]): BatchSummary {
  const sold = goats.filter((g) => g.sale);
  const left = goats.length - sold.length;
  return {
    ...batch,
    goats,
    sold,
    left,
    kg: sum(goats.map((g) => g.purchaseWeight)),
    cost: sum(goats.map((g) => g.purchasePrice)),
    revenue: sum(sold.map((g) => g.sale!.amount)),
    profit: sum(sold.map((g) => g.sale!.amount - g.purchasePrice)),
    status: goats.length && left === 0 ? "Fully sold" : sold.length ? "Selling" : "On farm",
  };
}

async function GoatBatches({ searchParams }: { searchParams: PageProps<"/goats">["searchParams"] }) {
  await requireAuthority();
  // "Today" (days on farm) is per request: keep it out of prefetch renders.
  await connection();
  const [batchList, goats, params] = await Promise.all([listBatches(), listGoats(), searchParams]);
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  const byBatch = new Map<string, Goat[]>();
  for (const g of goats) byBatch.set(g.batchId, [...(byBatch.get(g.batchId) ?? []), g]);
  const batches = batchList.map((b) => summarise(b, byBatch.get(b.id) ?? []));

  const picked = batches.find((b) => b.id === one(params.batch)) ?? batches[0];
  const addParam = one(params.add);
  // ?add=new opens the form for a new batch; ?add=<batch id> adds goats to that batch.
  const adding = batches.length === 0 ? "new" : addParam === "new" || batches.some((b) => b.id === addParam) ? addParam! : null;
  const saved = one(params.saved);

  const onFarm = goats.filter((g) => !g.sale);
  const sold = goats.filter((g) => g.sale);
  const soldProfit = sum(sold.map((g) => g.sale!.amount - g.purchasePrice));
  const here = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ ...(picked ? { batch: picked.id } : {}), ...extra });
    return `/goats${q.size ? `?${q}` : ""}`;
  };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">
            {batches.length} {batches.length === 1 ? "batch" : "batches"} · {onFarm.length} {onFarm.length === 1 ? "goat" : "goats"} on farm
          </span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Goat batches</h1>
        </div>
        {adding ? null : (
          <Link href={here({ add: "new" })} scroll={false} className="btn-primary">
            + New batch
          </Link>
        )}
      </header>

      <div className="stat-grid">
        <Kpi label="Goats bought" value={String(goats.length)} sub={`${batches.length} ${batches.length === 1 ? "batch" : "batches"} · ${rupees(sum(goats.map((g) => g.purchasePrice)))}`} />
        <Kpi label="Goats sold" value={String(sold.length)} sub={`${rupees(sum(sold.map((g) => g.sale!.amount)))} received`} />
        <Kpi label="On farm now" value={String(onFarm.length)} sub={`${round1(sum(onFarm.map((g) => g.purchaseWeight)))} kg when bought`} />
        <Kpi label="Money in goats on farm" value={rupees(sum(onFarm.map((g) => g.purchasePrice)))} sub="Purchase cost, not yet sold" />
        <Kpi
          label="Profit on goats sold"
          value={signedRupees(soldProfit)}
          sub={sold.length ? "Sale price minus purchase price" : "No sales yet"}
          tone={soldProfit < 0 ? "warn" : undefined}
        />
      </div>

      {adding ? (
        <GoatPurchase
          key={adding}
          batches={batches.map((b) => ({ id: b.id, name: b.name, boughtText: longDate(b.purchaseDate) }))}
          initialBatch={adding}
          suggestedBatchName={nextBatchName(batches.map((b) => b.name))}
          suggestedTag={nextTag(goats.map((g) => g.tag))}
          existingTags={goats.map((g) => g.tag)}
          today={today}
          closeHref={batches.length ? here() : undefined}
        />
      ) : null}

      {saved ? <p className="rounded-lg bg-ok-bg px-3 py-2 text-sm text-ok-fg" role="status">{saved}</p> : null}

      {picked ? (
        <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          <nav aria-label="Batches" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Batches</h2>
            <ul className="flex flex-col gap-3">
              {batches.map((b) => {
                const on = b.id === picked.id;
                return (
                  <li key={b.id}>
                    <Link
                      href={`/goats?batch=${b.id}`}
                      scroll={false}
                      aria-current={on ? "page" : undefined}
                      className={`flex flex-col gap-1.5 rounded-2xl p-4 text-ink no-underline transition-colors hover:text-ink ${
                        on ? "border-2 border-brand bg-ok-bg/40" : "border border-line bg-surface hover:bg-subtle"
                      }`}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="font-semibold">{b.name}</span>
                        <Pill tone={STATUS_TONE[b.status]}>{b.status}</Pill>
                      </span>
                      <span className="text-[13px] text-muted">
                        {b.goats.length} {b.goats.length === 1 ? "goat" : "goats"} · {round1(b.kg)} kg · bought {longDate(b.purchaseDate)} · {rupees(b.cost)}
                      </span>
                      <span className={`text-sm font-semibold ${b.sold.length === 0 ? "text-muted" : b.profit >= 0 ? "text-ok-fg" : "text-bad-fg"}`}>
                        {b.sold.length === 0 ? "No sales yet" : `Profit on ${b.sold.length} sold ${signedRupees(b.profit)}`}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <BatchDetail batch={picked} today={today} addHref={here({ add: picked.id })} />
        </div>
      ) : null}
    </>
  );
}

function BatchDetail({ batch: b, today, addHref }: { batch: BatchSummary; today: string; addHref: string }) {
  const lastSale = b.sold.map((g) => g.sale!.date).sort().at(-1);
  const heldDays = daysBetween(b.purchaseDate, b.left === 0 && lastSale ? lastSale : today);
  const pct = b.goats.length ? Math.round((b.sold.length / b.goats.length) * 100) : 0;

  const goats: BatchGoat[] = b.goats.map((g) => ({
    id: g.id,
    tag: g.tag,
    weight: g.purchaseWeight,
    price: g.purchasePrice,
    daysText: g.sale ? `${formatDate(g.sale.date)} · after ${daysBetween(g.purchaseDate, g.sale.date)} days` : `${daysBetween(g.purchaseDate, today)} days`,
    ...(g.sale ? { sale: { date: g.sale.date, weight: g.sale.weight, amount: g.sale.amount, ...(g.sale.buyer ? { buyer: g.sale.buyer } : {}) } } : {}),
  }));

  // Sales grouped by day: one line per selling trip.
  const byDate = new Map<string, Goat[]>();
  for (const g of b.sold) byDate.set(g.sale!.date, [...(byDate.get(g.sale!.date) ?? []), g]);
  const sales = [...byDate.entries()].sort(([a], [z]) => z.localeCompare(a));

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Card className="flex flex-col gap-5 p-5 sm:p-6" aria-label={`${b.name} summary`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted">
              Bought {longDate(b.purchaseDate)}
              {b.seller ? ` from ${b.seller}` : ""} · {heldDays} days {b.left === 0 && b.goats.length ? "held" : "on farm"}
            </span>
            <h2 className="flex items-center gap-3 text-2xl font-semibold">
              {b.name} <Pill tone={STATUS_TONE[b.status]}>{b.status}</Pill>
            </h2>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <Link href={addHref} scroll={false} className="btn-secondary btn-sm">
              + Add goats to this batch
            </Link>
          </div>
          <BatchEditor key={b.id} batch={{ id: b.id, name: b.name, purchaseDate: b.purchaseDate, ...(b.seller ? { seller: b.seller } : {}) }} today={today} />
        </div>
        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-subtle p-4 sm:grid-cols-4">
          <Figure label="Bought" value={rupees(b.cost)} sub={`${b.goats.length} goats · ${round1(b.kg)} kg`} />
          <Figure label="Sold" value={rupees(b.revenue)} sub={`${b.sold.length} goats`} />
          <Figure label="Still on farm" value={String(b.left)} sub={`${rupees(sum(b.goats.filter((g) => !g.sale).map((g) => g.purchasePrice)))} invested`} />
          <Figure
            label={b.sold.length === 0 ? "Profit" : b.profit >= 0 ? "Profit on goats sold" : "Loss on goats sold"}
            value={b.sold.length === 0 ? "—" : signedRupees(b.profit)}
            tone={b.sold.length === 0 ? undefined : b.profit >= 0 ? "ok" : "bad"}
          />
        </dl>
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[13px] text-muted">
            <span>
              {b.sold.length} of {b.goats.length} sold
            </span>
            <span>{pct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-subtle" aria-hidden="true">
            <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </Card>

      {b.goats.length ? (
        <BatchGoats key={b.id} batchId={b.id} batchName={b.name} goats={goats} today={today} minDate={b.purchaseDate} />
      ) : (
        <Card className="p-5 sm:p-6">
          <Empty>No goats in this batch yet. Use “Add goats to this batch” above.</Empty>
        </Card>
      )}

      <Card className="flex flex-col gap-4 p-5 sm:p-6" aria-label={`Sales from ${b.name}`}>
        <h3 className="text-lg font-semibold">Sales from this batch</h3>
        {sales.length === 0 ? (
          <Empty>No goats sold from this batch yet. Tick goats above when you sell them.</Empty>
        ) : (
          <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className="th pl-5 sm:pl-6">Sale date</th>
                  <th className="th">Goats</th>
                  <th className="th text-right">Total weight</th>
                  <th className="th text-right">Amount received</th>
                  <th className="th pr-5 text-right sm:pr-6">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {sales.map(([date, gs]) => {
                  const pr = sum(gs.map((g) => g.sale!.amount - g.purchasePrice));
                  const ids = gs.map((g) => g.tag);
                  return (
                    <tr key={date} className="align-top">
                      <td className="td pl-5 whitespace-nowrap sm:pl-6">
                        {longDate(date)}
                        <span className="block text-[13px] text-muted">{daysBetween(b.purchaseDate, date)} days after purchase</span>
                      </td>
                      <td className="td">
                        {gs.length} {gs.length === 1 ? "goat" : "goats"}
                        <span className="block text-[13px] text-muted">{ids.length > 6 ? `${ids.slice(0, 5).join(", ")} and ${ids.length - 5} more` : ids.join(", ")}</span>
                      </td>
                      <td className="td text-right tabular-nums">{round1(sum(gs.map((g) => g.sale!.weight)))} kg</td>
                      <td className="td text-right tabular-nums">{rupees(sum(gs.map((g) => g.sale!.amount)))}</td>
                      <td className={`td pr-5 text-right font-semibold tabular-nums sm:pr-6 ${pr >= 0 ? "text-ok-fg" : "text-bad-fg"}`}>{signedRupees(pr)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {b.sold.length === 0 ? (
        <details className="self-start text-sm">
          <summary className="cursor-pointer text-muted hover:text-ink">Delete this batch</summary>
          <ActionForm action={removeGoatBatch} className="mt-3 flex max-w-sm flex-col gap-2 rounded-xl border border-line bg-surface p-4">
            <input type="hidden" name="batchId" value={b.id} />
            <p className="text-[13px] text-muted">
              Delete {b.name} and its {b.goats.length} {b.goats.length === 1 ? "goat" : "goats"}? Only for a batch entered by mistake.
            </p>
            <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
              Yes, delete {b.name}
            </SubmitButton>
          </ActionForm>
        </details>
      ) : null}
    </div>
  );
}

function Figure({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "ok" | "bad" }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`font-display text-xl font-semibold tabular-nums ${tone === "ok" ? "text-ok-fg" : tone === "bad" ? "text-bad-fg" : ""}`}>{value}</dd>
      {sub ? <dd className="text-[13px] text-muted">{sub}</dd> : null}
    </div>
  );
}

/** "Batch 3" after Batch 1 and Batch 2. */
function nextBatchName(names: string[]): string {
  const taken = new Set(names.map((n) => n.toLowerCase()));
  let n = names.length + 1;
  while (taken.has(`batch ${n}`)) n++;
  return `Batch ${n}`;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function signedRupees(n: number) {
  return n < 0 ? `−${rupees(-n)}` : n > 0 ? `+${rupees(n)}` : rupees(0);
}
