"use client";

import { Fragment, useActionState, useCallback, useId, useState, type MouseEvent } from "react";
import { recordGoatSales, removeGoat, undoGoatSale } from "@/app/actions/goats";
import { rupees } from "@/lib/format";
import { SubmitButton } from "./action-form";
import { GoatEditForm } from "./goat-edit";
import { Notice, Totals, toNum } from "./goat-entry";
import { DeleteSummary, ICON_BUTTON, PencilIcon } from "./ui";

export interface BatchGoat {
  id: string;
  tag: string;
  weight: number;
  price: number;
  /** "12 days" on farm, or "Sold 19 Nov · after 52 days" */
  daysText: string;
  sale?: { date: string; weight: number; amount: number; buyer?: string };
}

type Filter = "all" | "farm" | "sold";

/**
 * The goats in one batch. Tick as many goats as you like (or all of them),
 * then record their sale together: one date and buyer, a weight and amount per goat.
 */
export function BatchGoats({ batchId, batchName, goats, today, minDate }: { batchId: string; batchName: string; goats: BatchGoat[]; today: string; minDate: string }) {
  const id = useId();
  const [filter, setFilter] = useState<Filter>("all");
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [entries, setEntries] = useState<Record<string, { weight: string; amount: string }>>({});
  const [rate, setRate] = useState("");
  /** The goat whose edit form is open under its row. */
  const [editing, setEditing] = useState<string | null>(null);
  const closeEdit = useCallback(() => setEditing(null), []);
  const toggleEdit = (goatId: string) => setEditing((cur) => (cur === goatId ? null : goatId));

  /** A click anywhere on a row (not on its checkbox or buttons) opens that goat for editing. */
  const openFromRow = (goatId: string) => (e: MouseEvent<HTMLTableRowElement>) => {
    if ((e.target as HTMLElement).closest("a, button, input, select, textarea, label, summary, details, form")) return;
    if (window.getSelection()?.toString()) return;
    toggleEdit(goatId);
  };

  const [state, formAction] = useActionState<{ ok?: boolean; error?: string; message?: string }, FormData>(async (prev, fd) => {
    const result = await recordGoatSales(prev, fd);
    if (result.ok) {
      setPicked(new Set());
      setEntries({});
      setRate("");
    }
    return result;
  }, {});

  const onFarm = goats.filter((g) => !g.sale);
  const sold = goats.filter((g) => g.sale);
  const shown = filter === "farm" ? onFarm : filter === "sold" ? sold : goats;
  // Keep the order of the register, not the order goats were ticked.
  const selected = onFarm.filter((g) => picked.has(g.id));
  const shownSellable = shown.filter((g) => !g.sale);
  const allShownPicked = shownSellable.length > 0 && shownSellable.every((g) => picked.has(g.id));

  const toggle = (goatId: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(goatId)) next.delete(goatId);
      else next.add(goatId);
      return next;
    });
  const toggleAllShown = () =>
    setPicked((p) => {
      const next = new Set(p);
      for (const g of shownSellable) {
        if (allShownPicked) next.delete(g.id);
        else next.add(g.id);
      }
      return next;
    });
  const entry = (goatId: string) => entries[goatId] ?? { weight: "", amount: "" };
  const setEntry = (goatId: string, patch: Partial<{ weight: string; amount: string }>) => setEntries((e) => ({ ...e, [goatId]: { ...entry(goatId), ...patch } }));

  // Sold by weight: fill every amount from its weight at sale × the rate.
  const fillFromRate = () => {
    const r = toNum(rate);
    if (!r) return;
    setEntries((e) => {
      const next = { ...e };
      for (const g of selected) {
        const w = toNum(next[g.id]?.weight ?? "");
        if (w) next[g.id] = { weight: next[g.id]!.weight, amount: String(Math.round(w * r)) };
      }
      return next;
    });
  };

  const income = selected.reduce((a, g) => a + toNum(entry(g.id).amount), 0);
  const saleKg = selected.reduce((a, g) => a + toNum(entry(g.id).weight), 0);
  const profit = selected.reduce((a, g) => (toNum(entry(g.id).amount) ? a + toNum(entry(g.id).amount) - g.price : a), 0);
  const missingRate = selected.some((g) => toNum(entry(g.id).weight) === 0);

  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: goats.length },
    { id: "farm", label: "On farm", count: onFarm.length },
    { id: "sold", label: "Sold", count: sold.length },
  ];

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-4 p-5 sm:p-6" aria-labelledby={`${id}-goats`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id={`${id}-goats`} className="text-lg font-semibold">
            Goats in {batchName}
          </h3>
          <nav aria-label="Filter goats" className="flex gap-1 text-sm">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={`min-h-9 cursor-pointer rounded-full px-3 font-semibold ${filter === f.id ? "bg-forest text-white" : "text-muted hover:bg-subtle hover:text-ink"}`}
              >
                {f.label} ({f.count})
              </button>
            ))}
          </nav>
        </div>
        {onFarm.length > 0 && filter !== "sold" ? (
          <p className="text-[13px] text-muted">
            To record a sale, tick the goats you sold. A sale form opens below the table. The box in the header ticks every goat in the list.
          </p>
        ) : null}

        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl bg-subtle px-4 py-6 text-center text-sm text-muted">
            {filter === "sold" && onFarm.length ? (
              <>
                <p>No goats sold from {batchName} yet. To record a sale, tick the goats you sold in the On farm list.</p>
                <button type="button" className="btn-primary btn-sm" onClick={() => setFilter("farm")}>
                  Show goats on farm ({onFarm.length})
                </button>
              </>
            ) : (
              <p>No goats in this list.</p>
            )}
          </div>
        ) : (
          <div className="relative -mx-5 max-h-[560px] overflow-auto sm:-mx-6">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="sticky top-0 z-[1] border-b border-line bg-surface">
                <tr>
                  <th className="th w-12 pl-5 sm:pl-6">
                    {shownSellable.length ? (
                      <input
                        type="checkbox"
                        checked={allShownPicked}
                        onChange={toggleAllShown}
                        aria-label={allShownPicked ? "Untick all goats in the list" : "Tick all goats on the farm in the list"}
                        className="size-5 cursor-pointer accent-brand"
                      />
                    ) : (
                      <span className="sr-only">Select</span>
                    )}
                  </th>
                  <th className="th">Goat ID</th>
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
                {shown.map((g) => {
                  const isPicked = picked.has(g.id);
                  const margin = g.sale ? g.sale.amount - g.price : null;
                  return (
                    <Fragment key={g.id}>
                    <tr
                      onClick={openFromRow(g.id)}
                      aria-current={editing === g.id ? "true" : undefined}
                      className={`cursor-pointer align-top transition-colors ${isPicked ? "bg-ok-bg/50" : editing === g.id ? "bg-[#eef6ec]" : "hover:bg-subtle"}`}
                    >
                      <td className="td pl-5 sm:pl-6">
                        {g.sale ? null : (
                          <input
                            type="checkbox"
                            checked={isPicked}
                            onChange={() => toggle(g.id)}
                            aria-label={`Sell ${g.tag}`}
                            className="mt-0.5 size-5 cursor-pointer accent-brand"
                          />
                        )}
                      </td>
                      <td className="td font-semibold">{g.tag}</td>
                      <td className="td text-right tabular-nums">{g.weight} kg</td>
                      <td className="td text-right tabular-nums">{rupees(g.price)}</td>
                      <td className="td whitespace-nowrap">
                        <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${g.sale ? "bg-neutral-bg text-neutral-fg" : "bg-ok-bg text-ok-fg"}`}>
                          {g.sale ? "Sold" : "On farm"}
                        </span>
                        <span className="block pt-1 text-[13px] text-muted">{g.daysText}</span>
                      </td>
                      <td className="td text-right tabular-nums">
                        {g.sale ? (
                          <>
                            {g.sale.weight} kg
                            <span className="block text-[13px] text-muted">{signed(g.sale.weight - g.weight)} kg</span>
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
                      <td className={`td text-right font-semibold tabular-nums ${margin === null ? "" : margin >= 0 ? "text-ok-fg" : "text-bad-fg"}`}>
                        {margin === null ? <span className="font-normal text-muted">—</span> : signedRupees(margin)}
                      </td>
                      <td className="td pr-5 text-right sm:pr-6">
                        <div className="flex items-start justify-end gap-2">
                        <button type="button" onClick={() => toggleEdit(g.id)} aria-expanded={editing === g.id} aria-label={`Edit ${g.tag}`} title={`Edit ${g.tag}`} className={`${ICON_BUTTON} text-brand`}>
                          <PencilIcon />
                        </button>
                        {/* Two-step so a stray tap can't undo a sale or delete a goat. */}
                        <details className="group relative inline-block text-left">
                          {g.sale ? (
                            <summary className="btn-secondary btn-sm list-none [&::-webkit-details-marker]:hidden">Undo sale</summary>
                          ) : (
                            <DeleteSummary label={`Remove ${g.tag}`} />
                          )}
                          <form action={g.sale ? undoGoatSale : removeGoat} className="absolute right-0 z-10 mt-2 flex w-60 flex-col gap-2 rounded-xl border border-line bg-surface p-3 shadow-lg">
                            <input type="hidden" name="goatId" value={g.id} />
                            <p className="text-[13px] text-muted">{g.sale ? `Put ${g.tag} back on the farm and delete its sale?` : `Delete ${g.tag} from ${batchName}?`}</p>
                            <button type="submit" className="btn-danger btn-sm">
                              {g.sale ? "Yes, undo sale" : "Yes, delete"}
                            </button>
                          </form>
                        </details>
                        </div>
                      </td>
                    </tr>
                    {editing === g.id ? (
                      <tr>
                        <td colSpan={9} className="px-5 pb-4 sm:px-6">
                          <GoatEditForm goat={g} today={today} minDate={minDate} onDone={closeEdit} />
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected.length > 0 ? (
        <section className="card flex flex-col gap-5 border-2 border-brand p-5 sm:p-6" aria-labelledby={`${id}-sell`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h3 id={`${id}-sell`} className="text-lg font-semibold">
                Sell {selected.length === 1 ? selected[0]!.tag : `${selected.length} goats`} from {batchName}
              </h3>
              <p className="text-sm text-muted">Enter each goat&apos;s weight on the day and the money received for it.</p>
            </div>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setPicked(new Set())}>
              Clear selection
            </button>
          </div>

          <form action={formAction} className="flex flex-col gap-5" aria-label={`Sell goats from ${batchName}`}>
            <input type="hidden" name="batchId" value={batchId} />
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-date`} className="label">
                  Sale date
                </label>
                <input id={`${id}-date`} name="date" type="date" defaultValue={today} min={minDate} max={today} required className="input" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-buyer`} className="label">
                  Sold to <span className="font-normal text-muted">(optional)</span>
                </label>
                <input id={`${id}-buyer`} name="buyer" maxLength={80} autoComplete="off" className="input" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-rate`} className="label">
                  Price per kg <span className="font-normal text-muted">(optional)</span>
                </label>
                <div className="flex gap-2">
                  <input id={`${id}-rate`} value={rate} onChange={(e) => setRate(e.target.value)} inputMode="numeric" placeholder="200" autoComplete="off" className="input" />
                  <button type="button" className="btn-secondary shrink-0" onClick={fillFromRate} disabled={!toNum(rate) || missingRate}>
                    Fill amounts
                  </button>
                </div>
                <span className="text-[13px] text-muted">{toNum(rate) && missingRate ? "Enter every weight first." : "Sold by weight? Works out each amount from its weight."}</span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-line pb-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)]" aria-hidden="true">
                <span className="text-[13px] font-semibold text-muted">Goat</span>
                <span className="text-[13px] font-semibold text-muted">Weight at sale (kg)</span>
                <span className="text-[13px] font-semibold text-muted">Sale amount (₹)</span>
                <span className="hidden text-right text-[13px] font-semibold text-muted sm:block">Profit</span>
              </div>
              <ol className="flex flex-col gap-2" aria-label="Goats being sold">
                {selected.map((g) => {
                  const e = entry(g.id);
                  const gain = toNum(e.weight) ? toNum(e.weight) - g.weight : null;
                  const margin = toNum(e.amount) ? toNum(e.amount) - g.price : null;
                  return (
                    <li key={g.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
                      <input type="hidden" name="goatId" value={g.id} />
                      <input type="hidden" name="tag" value={g.tag} />
                      <div className="flex min-h-11 flex-col justify-center">
                        <span className="font-semibold">{g.tag}</span>
                        <span className="text-[13px] text-muted">
                          Bought {g.weight} kg · {rupees(g.price)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <input
                          name="weight"
                          value={e.weight}
                          onChange={(ev) => setEntry(g.id, { weight: ev.target.value })}
                          inputMode="decimal"
                          autoComplete="off"
                          required
                          aria-label={`${g.tag} weight at sale in kg`}
                          className="input px-2.5 tabular-nums"
                        />
                        {gain !== null ? <span className="text-[13px] text-muted">Gain {signed(gain)} kg</span> : null}
                      </div>
                      <input
                        name="amount"
                        value={e.amount}
                        onChange={(ev) => setEntry(g.id, { amount: ev.target.value })}
                        inputMode="numeric"
                        autoComplete="off"
                        required
                        aria-label={`${g.tag} sale amount in rupees`}
                        className="input px-2.5 tabular-nums"
                      />
                      <span
                        className={`col-span-3 text-[13px] font-semibold tabular-nums sm:col-span-1 sm:flex sm:min-h-11 sm:items-center sm:justify-end sm:text-sm ${
                          margin === null ? "text-muted" : margin >= 0 ? "text-ok-fg" : "text-bad-fg"
                        }`}
                      >
                        {margin === null ? "—" : signedRupees(margin)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>

            <Totals
              items={[
                { label: "Goats", value: String(selected.length) },
                { label: "Total weight", value: `${Math.round(saleKg * 10) / 10} kg` },
                { label: "Sale total", value: rupees(income) },
                { label: "Profit", value: signedRupees(profit), tone: profit > 0 ? "ok" : profit < 0 ? "bad" : undefined },
              ]}
            />
            <div>
              <SubmitButton pendingText="Saving sale…">{selected.length > 1 ? `Record sale of ${selected.length} goats` : "Record sale"}</SubmitButton>
            </div>
            <Notice state={state} />
          </form>
        </section>
      ) : state.ok ? (
        <Notice state={state} />
      ) : null}
    </div>
  );
}

function signed(n: number) {
  const r = Math.round(n * 10) / 10;
  return r > 0 ? `+${r}` : String(r);
}

function signedRupees(n: number) {
  return n < 0 ? `−${rupees(-n)}` : n > 0 ? `+${rupees(n)}` : rupees(0);
}
