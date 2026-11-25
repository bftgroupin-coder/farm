"use client";

import { useActionState, useId, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { addGoatPurchases, recordGoatSales } from "@/app/actions/goats";
import { rupees } from "@/lib/format";
import { incrementTag, MAX_GOAT_ROWS, normalizeTag, parsePastedRows } from "@/lib/goats";
import type { ActionState } from "@/lib/types";
import { SubmitButton } from "./action-form";

export interface GoatOnFarm {
  tag: string;
  weight: number;
  price: number;
  date: string;
}

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;
type Tab = "single" | "table" | "sale";

/** Purchase (one goat or a table of goats) and sale entry for the goat register. */
export function GoatEntry({
  suggestedTag,
  existingTags,
  onFarm,
  today,
  initialTab = "single",
}: {
  suggestedTag: string;
  existingTags: string[];
  onFarm: GoatOnFarm[];
  today: string;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const tabs: { id: Tab; label: string }[] = [
    { id: "single", label: "Buy one goat" },
    { id: "table", label: "Buy many (table)" },
    { id: "sale", label: "Sell goats" },
  ];
  return (
    <section className="card flex flex-col gap-5 p-5 sm:p-6" aria-label="Goat entry">
      <div role="tablist" aria-label="Entry type" className="flex flex-wrap gap-1 self-start rounded-xl bg-subtle p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-10 cursor-pointer rounded-lg px-4 text-sm font-semibold transition-colors ${
              tab === t.id ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "single" ? <SinglePurchase suggestedTag={suggestedTag} existingTags={existingTags} today={today} /> : null}
        {tab === "table" ? <TablePurchase suggestedTag={suggestedTag} existingTags={existingTags} today={today} /> : null}
        {tab === "sale" ? <SaleTable onFarm={onFarm} existingTags={existingTags} today={today} /> : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

function useBatchAction(action: Action, onSaved: () => void) {
  return useActionState<ActionState, FormData>(async (prev, fd) => {
    const result = await action(prev, fd);
    if (result.ok) onSaved();
    return result;
  }, {});
}

function Notice({ state }: { state: ActionState }) {
  return (
    <p aria-live="polite" className="empty:hidden text-sm">
      {state.error ? (
        <span className="block rounded-lg bg-bad-bg px-3 py-2 text-bad-fg">{state.error}</span>
      ) : state.ok && state.message ? (
        <span className="block rounded-lg bg-ok-bg px-3 py-2 text-ok-fg">{state.message}</span>
      ) : null}
    </p>
  );
}

function SharedFields({ dateLabel, partyName, partyLabel, today }: { dateLabel: string; partyName: string; partyLabel: string; today: string }) {
  const id = useId();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-date`} className="label">
          {dateLabel}
        </label>
        <input id={`${id}-date`} name="date" type="date" defaultValue={today} max={today} required className="input" />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-party`} className="label">
          {partyLabel} <span className="font-normal text-muted">(optional)</span>
        </label>
        <input id={`${id}-party`} name={partyName} maxLength={80} className="input" autoComplete="off" />
      </div>
    </div>
  );
}

const isNum = (s: string) => /^\d+(\.\d+)?$/.test(s);
const toNum = (s: string) => (isNum(s.trim()) ? Number(s) : 0);

/* ------------------------------------------------------------------ */
/* Buy one goat                                                        */
/* ------------------------------------------------------------------ */

function SinglePurchase({ suggestedTag, existingTags, today }: { suggestedTag: string; existingTags: string[]; today: string }) {
  const id = useId();
  // null = use the suggested next tag (follows the register as it grows)
  const [tag, setTag] = useState<string | null>(null);
  const [weight, setWeight] = useState("");
  const [price, setPrice] = useState("");
  const [state, formAction] = useBatchAction(addGoatPurchases, () => {
    setTag(null);
    setWeight("");
    setPrice("");
  });

  const shownTag = tag ?? suggestedTag;
  const duplicate = existingTags.includes(normalizeTag(shownTag));
  const perKg = toNum(weight) > 0 && toNum(price) > 0 ? toNum(price) / toNum(weight) : 0;

  return (
    <form action={formAction} className="flex flex-col gap-5" aria-label="Buy one goat">
      <input type="hidden" name="mode" value="single" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-tag`} className="label">
            Goat ID
          </label>
          <input
            id={`${id}-tag`}
            name="tag"
            value={shownTag}
            onChange={(e) => setTag(e.target.value)}
            required
            maxLength={20}
            autoCapitalize="characters"
            autoComplete="off"
            className="input font-semibold uppercase"
            aria-describedby={duplicate ? `${id}-dup` : undefined}
          />
          {duplicate ? (
            <span id={`${id}-dup`} className="text-[13px] text-bad-fg">
              {normalizeTag(shownTag)} is already on the register.
            </span>
          ) : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-weight`} className="label">
            Weight (kg)
          </label>
          <input id={`${id}-weight`} name="weight" value={weight} onChange={(e) => setWeight(e.target.value)} required inputMode="decimal" placeholder="15" className="input" autoComplete="off" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-price`} className="label">
            Purchase price (₹)
          </label>
          <input id={`${id}-price`} name="price" value={price} onChange={(e) => setPrice(e.target.value)} required inputMode="numeric" placeholder="2500" className="input" autoComplete="off" />
          {perKg ? <span className="text-[13px] text-muted">{rupees(perKg)} per kg</span> : null}
        </div>
      </div>
      <SharedFields dateLabel="Purchase date" partyName="seller" partyLabel="Bought from" today={today} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>Add goat</SubmitButton>
        <span className="text-[13px] text-muted">The next ID is filled in for you. Change it if the ear tag says otherwise.</span>
      </div>
      <Notice state={state} />
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Entry grid shared by the purchase and sale tables                   */
/* ------------------------------------------------------------------ */

interface Row {
  key: number;
  /** null = take the suggested tag (purchase table only) */
  tag: string | null;
  weight: string;
  money: string;
}

let rowKey = 0;
const blankRow = (): Row => ({ key: ++rowKey, tag: null, weight: "", money: "" });
const blankRows = (n: number) => Array.from({ length: n }, blankRow);

const GRID = "grid grid-cols-[1.5rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-start gap-2";

function EntryGrid({
  rows,
  setRows,
  moneyName,
  moneyLabel,
  tagPlaceholder,
  tagListId,
  rowHint,
}: {
  rows: Row[];
  setRows: (fn: (rows: Row[]) => Row[]) => void;
  moneyName: string;
  moneyLabel: string;
  /** The tag a row will get if left blank (purchase), or just a hint (sale). */
  tagPlaceholder: (index: number) => string;
  tagListId?: string;
  rowHint?: (row: Row, index: number) => ReactNode;
}) {
  const gridId = useId();
  const cellId = (r: number, c: number) => `${gridId}-${r}-${c}`;
  const focusCell = (r: number, c: number) => document.getElementById(cellId(r, c))?.focus();

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: number) => setRows((rs) => (rs.length === 1 ? [blankRow()] : rs.filter((r) => r.key !== key)));
  const add = (n: number) => setRows((rs) => [...rs, ...blankRows(Math.min(n, MAX_GOAT_ROWS - rs.length))]);

  // Enter moves down a row (adding one at the bottom) instead of submitting.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (r === rows.length - 1) {
      if (rows.length >= MAX_GOAT_ROWS) return;
      flushSync(() => add(1));
    }
    focusCell(r + 1, c);
  };

  // Pasting several lines (from Excel, Sheets or a WhatsApp message) fills several rows.
  const onPaste = (e: ClipboardEvent<HTMLInputElement>, r: number) => {
    const text = e.clipboardData.getData("text");
    if (!/[\n\t]/.test(text.trim())) return;
    const lines = parsePastedRows(text).filter((cells) => cells.some(isNum));
    if (!lines.length) return;
    e.preventDefault();
    setRows((rs) => {
      const next = [...rs];
      lines.slice(0, MAX_GOAT_ROWS - r).forEach((cells, i) => {
        let tag: string | null = null;
        let weight = "";
        let money = "";
        if (cells.length >= 3) [tag, weight, money] = cells as [string, string, string];
        else if (cells.length === 2) {
          if (isNum(cells[0]!)) [weight, money] = cells as [string, string];
          else [tag, weight] = cells as [string, string];
        } else if (isNum(cells[0]!)) weight = cells[0]!;
        else tag = cells[0]!;
        const row: Row = { key: next[r + i]?.key ?? ++rowKey, tag: tag === null ? null : normalizeTag(tag), weight, money };
        next[r + i] = row;
      });
      return next;
    });
  };

  const hasData = (row: Row) => Boolean(row.weight.trim() || row.money.trim() || row.tag);

  return (
    <div className="flex flex-col gap-2">
      <div className={`${GRID} border-b border-line pb-2`} aria-hidden="true">
        <span className="text-[13px] font-semibold text-muted">#</span>
        <span className="text-[13px] font-semibold text-muted">Goat ID</span>
        <span className="text-[13px] font-semibold text-muted">Weight (kg)</span>
        <span className="text-[13px] font-semibold text-muted">{moneyLabel}</span>
        <span />
      </div>
      <ol className="flex flex-col gap-2" aria-label="Goats">
        {rows.map((row, i) => {
          const placeholder = tagPlaceholder(i);
          // A row with data but no typed tag takes the suggested one; empty rows stay empty and are skipped.
          const tagValue = row.tag ?? (hasData(row) && placeholder ? placeholder : "");
          const hint = rowHint?.(row, i);
          return (
            <li key={row.key} className="flex flex-col gap-1">
              <div className={GRID}>
                <span className="flex min-h-11 items-center text-[13px] tabular-nums text-muted">{i + 1}</span>
                <input
                  id={cellId(i, 0)}
                  name="tag"
                  value={tagValue}
                  placeholder={placeholder}
                  onChange={(e) => update(row.key, { tag: e.target.value })}
                  onKeyDown={(e) => onKeyDown(e, i, 0)}
                  onPaste={(e) => onPaste(e, i)}
                  list={tagListId}
                  maxLength={20}
                  autoCapitalize="characters"
                  autoComplete="off"
                  aria-label={`Row ${i + 1} goat ID`}
                  className="input px-2.5 font-semibold uppercase"
                />
                <input
                  id={cellId(i, 1)}
                  name="weight"
                  value={row.weight}
                  onChange={(e) => update(row.key, { weight: e.target.value })}
                  onKeyDown={(e) => onKeyDown(e, i, 1)}
                  onPaste={(e) => onPaste(e, i)}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label={`Row ${i + 1} weight in kg`}
                  className="input px-2.5 tabular-nums"
                />
                <input
                  id={cellId(i, 2)}
                  name={moneyName}
                  value={row.money}
                  onChange={(e) => update(row.key, { money: e.target.value })}
                  onKeyDown={(e) => onKeyDown(e, i, 2)}
                  onPaste={(e) => onPaste(e, i)}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`Row ${i + 1} ${moneyLabel.toLowerCase()}`}
                  className="input px-2.5 tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => remove(row.key)}
                  aria-label={`Remove row ${i + 1}`}
                  className="flex size-11 cursor-pointer items-center justify-center rounded-[10px] text-muted hover:bg-bad-bg hover:text-bad-fg"
                >
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              {hint ? <div className="pl-8 text-[13px]">{hint}</div> : null}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="button" className="btn-secondary btn-sm" onClick={() => add(1)} disabled={rows.length >= MAX_GOAT_ROWS}>
          + Add row
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => add(10)} disabled={rows.length >= MAX_GOAT_ROWS}>
          + Add 10 rows
        </button>
        <span className="text-[13px] text-muted">Enter jumps to the next row. You can paste rows copied from Excel or WhatsApp. Blank rows are skipped.</span>
      </div>
    </div>
  );
}

function Totals({ items }: { items: { label: string; value: string; tone?: "ok" | "bad" }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-xl bg-subtle p-4 sm:grid-cols-4">
      {items.map((it) => (
        <div key={it.label} className="flex flex-col gap-0.5">
          <dt className="text-[13px] text-muted">{it.label}</dt>
          <dd className={`font-display text-xl font-semibold tabular-nums ${it.tone === "ok" ? "text-ok-fg" : it.tone === "bad" ? "text-bad-fg" : ""}`}>{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ */
/* Buy many goats                                                      */
/* ------------------------------------------------------------------ */

const START_ROWS = 5;

function TablePurchase({ suggestedTag, existingTags, today }: { suggestedTag: string; existingTags: string[]; today: string }) {
  const [rows, setRows] = useState(() => blankRows(START_ROWS));
  const [state, formAction] = useBatchAction(addGoatPurchases, () => setRows(blankRows(START_ROWS)));

  // Each row's suggested tag follows the row above it: G061, G062, …
  const suggestions: string[] = [];
  rows.forEach((_, i) => {
    if (i === 0) return suggestions.push(suggestedTag);
    const typedAbove = rows[i - 1]!.tag;
    suggestions.push(incrementTag(typedAbove ? normalizeTag(typedAbove) : suggestions[i - 1]!));
  });

  const existing = new Set(existingTags);
  const filled = rows.filter((r) => r.weight.trim() || r.money.trim() || r.tag);
  const effectiveTags = rows.map((r, i) => (r.tag !== null ? normalizeTag(r.tag) : filled.includes(r) ? suggestions[i]! : ""));
  const kg = filled.reduce((a, r) => a + toNum(r.weight), 0);
  const cost = filled.reduce((a, r) => a + toNum(r.money), 0);

  return (
    <form action={formAction} className="flex flex-col gap-5" aria-label="Buy many goats">
      <SharedFields dateLabel="Purchase date (for all rows)" partyName="seller" partyLabel="Bought from" today={today} />
      <EntryGrid
        rows={rows}
        setRows={setRows}
        moneyName="price"
        moneyLabel="Purchase price (₹)"
        tagPlaceholder={(i) => suggestions[i]!}
        rowHint={(row, i) => {
          const tag = effectiveTags[i]!;
          if (!tag) return null;
          if (existing.has(tag)) return <span className="text-bad-fg">{tag} is already on the register.</span>;
          if (effectiveTags.indexOf(tag) !== i) return <span className="text-bad-fg">{tag} is entered twice.</span>;
          return null;
        }}
      />
      <Totals
        items={[
          { label: "Goats", value: String(filled.length) },
          { label: "Total weight", value: `${Math.round(kg * 10) / 10} kg` },
          { label: "Total cost", value: rupees(cost) },
          { label: "Average per kg", value: kg > 0 && cost > 0 ? rupees(cost / kg) : "—" },
        ]}
      />
      <div>
        <SubmitButton pendingText="Saving goats…">{filled.length > 1 ? `Add ${filled.length} goats` : "Add goats"}</SubmitButton>
      </div>
      <Notice state={state} />
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Sell goats                                                          */
/* ------------------------------------------------------------------ */

function SaleTable({ onFarm, existingTags, today }: { onFarm: GoatOnFarm[]; existingTags: string[]; today: string }) {
  const listId = useId();
  const [rows, setRows] = useState(() => blankRows(3));
  const [state, formAction] = useBatchAction(recordGoatSales, () => setRows(blankRows(3)));

  const byTag = new Map(onFarm.map((g) => [g.tag, g]));
  const existing = new Set(existingTags);
  const lookup = (row: Row) => (row.tag ? byTag.get(normalizeTag(row.tag)) : undefined);

  const filled = rows.filter((r) => r.weight.trim() || r.money.trim() || r.tag);
  const income = filled.reduce((a, r) => a + toNum(r.money), 0);
  const profit = filled.reduce((a, r) => {
    const g = lookup(r);
    return g && toNum(r.money) ? a + toNum(r.money) - g.price : a;
  }, 0);

  if (onFarm.length === 0) {
    return <p className="rounded-xl bg-subtle px-4 py-6 text-center text-sm text-muted">There are no goats on the farm to sell. Add a purchase first.</p>;
  }

  return (
    <form action={formAction} className="flex flex-col gap-5" aria-label="Sell goats">
      <SharedFields dateLabel="Sale date (for all rows)" partyName="buyer" partyLabel="Sold to" today={today} />
      <datalist id={listId}>
        {onFarm.map((g) => (
          <option key={g.tag} value={g.tag}>
            {`${g.weight} kg · ${rupees(g.price)}`}
          </option>
        ))}
      </datalist>
      <EntryGrid
        rows={rows}
        setRows={setRows}
        moneyName="amount"
        moneyLabel="Sale amount (₹)"
        tagPlaceholder={() => onFarm[0]!.tag}
        tagListId={listId}
        rowHint={(row) => {
          if (!row.tag?.trim()) return null;
          const tag = normalizeTag(row.tag);
          const g = byTag.get(tag);
          if (!g) return <span className="text-bad-fg">{existing.has(tag) ? `${tag} is already sold.` : `No goat with ID ${tag}.`}</span>;
          const gain = toNum(row.weight) ? toNum(row.weight) - g.weight : null;
          const margin = toNum(row.money) ? toNum(row.money) - g.price : null;
          return (
            <span className="flex flex-wrap gap-x-3 text-muted">
              <span>
                Bought at {g.weight} kg for {rupees(g.price)}
              </span>
              {gain !== null ? <span>Gain {signed(gain)} kg</span> : null}
              {margin !== null ? <span className={`font-semibold ${margin >= 0 ? "text-ok-fg" : "text-bad-fg"}`}>Profit {signedRupees(margin)}</span> : null}
            </span>
          );
        }}
      />
      <Totals
        items={[
          { label: "Goats", value: String(filled.length) },
          { label: "Sale total", value: rupees(income) },
          { label: "Profit", value: signedRupees(profit), tone: profit > 0 ? "ok" : profit < 0 ? "bad" : undefined },
          { label: "On farm now", value: String(onFarm.length) },
        ]}
      />
      <div>
        <SubmitButton pendingText="Saving sale…">{filled.length > 1 ? `Record ${filled.length} sales` : "Record sale"}</SubmitButton>
      </div>
      <Notice state={state} />
    </form>
  );
}

function signed(n: number) {
  const r = Math.round(n * 10) / 10;
  return r > 0 ? `+${r}` : String(r);
}

function signedRupees(n: number) {
  return n < 0 ? `−${rupees(-n)}` : n > 0 ? `+${rupees(n)}` : rupees(0);
}
