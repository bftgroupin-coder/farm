"use client";

import Link from "next/link";
import { useActionState, useId, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { addGoatPurchases } from "@/app/actions/goats";
import { rupees } from "@/lib/format";
import { incrementTag, MAX_GOAT_ROWS, normalizeTag, parsePastedRows } from "@/lib/goats";
import type { ActionState } from "@/lib/types";
import { SubmitButton } from "./action-form";

export interface BatchOption {
  id: string;
  name: string;
  /** e.g. "12 May 2026" */
  boughtText: string;
}

type Mode = "single" | "table";

/**
 * Buy goats. First choose the batch: a new one (name, date, seller) or one
 * that already exists. Then enter one goat, or a table of many.
 */
export function GoatPurchase({
  batches,
  initialBatch,
  suggestedBatchName,
  suggestedTag,
  existingTags,
  today,
  closeHref,
}: {
  batches: BatchOption[];
  /** "new" or a batch id */
  initialBatch: string;
  suggestedBatchName: string;
  suggestedTag: string;
  existingTags: string[];
  today: string;
  closeHref?: string;
}) {
  const id = useId();
  const [target, setTarget] = useState(initialBatch);
  const [mode, setMode] = useState<Mode>("table");
  const [state, formAction] = useActionState(addGoatPurchases, {});
  const existing = batches.find((b) => b.id === target);
  const modes: { id: Mode; label: string }[] = [
    { id: "single", label: "One goat at a time" },
    { id: "table", label: "Table (many goats)" },
  ];

  return (
    <section className="card flex flex-col gap-5 p-5 sm:p-6" aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={`${id}-title`} className="text-xl font-semibold">
            {existing ? `Add goats to ${existing.name}` : "New batch"}
          </h2>
          <p className="text-sm text-muted">Choose the batch, then enter the goats in it. Each goat gets its own ID, weight and price.</p>
        </div>
        {closeHref ? (
          <Link href={closeHref} scroll={false} className="btn-secondary btn-sm">
            Close
          </Link>
        ) : null}
      </div>

      <form action={formAction} className="flex flex-col gap-5" aria-label="Buy goats">
        <input type="hidden" name="mode" value={mode} />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-batch`} className="label">
              Batch
            </label>
            <select id={`${id}-batch`} name="batch" value={target} onChange={(e) => setTarget(e.target.value)} className="input">
              <option value="new">+ New batch</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · bought {b.boughtText}
                </option>
              ))}
            </select>
          </div>
          {existing ? (
            <p className="self-end pb-2.5 text-[13px] text-muted sm:col-span-2">
              The goats are added to {existing.name} with its purchase date, {existing.boughtText}.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-name`} className="label">
                  Batch name
                </label>
                <input id={`${id}-name`} name="batchName" defaultValue={suggestedBatchName} required maxLength={40} autoComplete="off" className="input" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-date`} className="label">
                  Purchase date
                </label>
                <input id={`${id}-date`} name="date" type="date" defaultValue={today} max={today} required className="input" />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-start-2">
                <label htmlFor={`${id}-seller`} className="label">
                  Bought from <span className="font-normal text-muted">(optional)</span>
                </label>
                <input id={`${id}-seller`} name="seller" maxLength={80} autoComplete="off" className="input" />
              </div>
            </>
          )}
        </div>

        <div role="tablist" aria-label="How to enter goats" className="flex flex-wrap gap-1 self-start rounded-xl bg-subtle p-1">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`min-h-10 cursor-pointer rounded-lg px-4 text-sm font-semibold transition-colors ${
                mode === m.id ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="flex flex-col gap-5">
          {mode === "single" ? (
            <SingleGoat suggestedTag={suggestedTag} existingTags={existingTags} />
          ) : (
            <GoatTable suggestedTag={suggestedTag} existingTags={existingTags} />
          )}
        </div>
        <Notice state={state} />
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

export function Notice({ state }: { state: ActionState }) {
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

export const isNum = (s: string) => /^\d+(\.\d+)?$/.test(s);
export const toNum = (s: string) => (isNum(s.trim()) ? Number(s) : 0);

export function Totals({ items }: { items: { label: string; value: string; tone?: "ok" | "bad" }[] }) {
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
/* One goat                                                            */
/* ------------------------------------------------------------------ */

function SingleGoat({ suggestedTag, existingTags }: { suggestedTag: string; existingTags: string[] }) {
  const id = useId();
  // null = use the suggested next tag (follows the register as it grows)
  const [tag, setTag] = useState<string | null>(null);
  const [weight, setWeight] = useState("");
  const [price, setPrice] = useState("");

  const shownTag = tag ?? suggestedTag;
  const duplicate = existingTags.includes(normalizeTag(shownTag));
  const perKg = toNum(weight) > 0 && toNum(price) > 0 ? toNum(price) / toNum(weight) : 0;

  return (
    <>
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
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>Save goat</SubmitButton>
        <span className="text-[13px] text-muted">The next ID is filled in for you. Change it if the ear tag says otherwise.</span>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Many goats                                                          */
/* ------------------------------------------------------------------ */

interface Row {
  key: number;
  /** null = take the suggested tag */
  tag: string | null;
  weight: string;
  money: string;
}

let rowKey = 0;
const blankRow = (): Row => ({ key: ++rowKey, tag: null, weight: "", money: "" });
const blankRows = (n: number) => Array.from({ length: n }, blankRow);

const START_ROWS = 5;
const GRID = "grid grid-cols-[1.5rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-start gap-2";

function GoatTable({ suggestedTag, existingTags }: { suggestedTag: string; existingTags: string[] }) {
  const gridId = useId();
  const [rows, setRows] = useState(() => blankRows(START_ROWS));
  const cellId = (r: number, c: number) => `${gridId}-${r}-${c}`;
  const focusCell = (r: number, c: number) => document.getElementById(cellId(r, c))?.focus();

  // Each row's suggested tag follows the row above it: G061, G062, …
  const suggestions: string[] = [];
  rows.forEach((_, i) => {
    if (i === 0) return suggestions.push(suggestedTag);
    const typedAbove = rows[i - 1]!.tag;
    suggestions.push(incrementTag(typedAbove ? normalizeTag(typedAbove) : suggestions[i - 1]!));
  });

  const hasData = (row: Row) => Boolean(row.weight.trim() || row.money.trim() || row.tag);
  const existing = new Set(existingTags);
  const filled = rows.filter(hasData);
  const effectiveTags = rows.map((r, i) => (r.tag !== null ? normalizeTag(r.tag) : hasData(r) ? suggestions[i]! : ""));
  const kg = filled.reduce((a, r) => a + toNum(r.weight), 0);
  const cost = filled.reduce((a, r) => a + toNum(r.money), 0);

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
        next[r + i] = { key: next[r + i]?.key ?? ++rowKey, tag: tag === null ? null : normalizeTag(tag), weight, money };
      });
      return next;
    });
  };

  const hint = (i: number): ReactNode => {
    const tag = effectiveTags[i]!;
    if (!tag) return null;
    if (existing.has(tag)) return <span className="text-bad-fg">{tag} is already on the register.</span>;
    if (effectiveTags.indexOf(tag) !== i) return <span className="text-bad-fg">{tag} is entered twice.</span>;
    return null;
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className={`${GRID} border-b border-line pb-2`} aria-hidden="true">
          <span className="text-[13px] font-semibold text-muted">#</span>
          <span className="text-[13px] font-semibold text-muted">Goat ID</span>
          <span className="text-[13px] font-semibold text-muted">Weight (kg)</span>
          <span className="text-[13px] font-semibold text-muted">Purchase price (₹)</span>
          <span />
        </div>
        <ol className="flex flex-col gap-2" aria-label="Goats">
          {rows.map((row, i) => {
            // A row with data but no typed tag takes the suggested one; empty rows stay empty and are skipped.
            const tagValue = row.tag ?? (hasData(row) ? suggestions[i]! : "");
            const rowHint = hint(i);
            return (
              <li key={row.key} className="flex flex-col gap-1">
                <div className={GRID}>
                  <span className="flex min-h-11 items-center text-[13px] tabular-nums text-muted">{i + 1}</span>
                  <input
                    id={cellId(i, 0)}
                    name="tag"
                    value={tagValue}
                    placeholder={suggestions[i]}
                    onChange={(e) => update(row.key, { tag: e.target.value })}
                    onKeyDown={(e) => onKeyDown(e, i, 0)}
                    onPaste={(e) => onPaste(e, i)}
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
                    name="price"
                    value={row.money}
                    onChange={(e) => update(row.key, { money: e.target.value })}
                    onKeyDown={(e) => onKeyDown(e, i, 2)}
                    onPaste={(e) => onPaste(e, i)}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label={`Row ${i + 1} purchase price`}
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
                {rowHint ? <div className="pl-8 text-[13px]">{rowHint}</div> : null}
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
      <Totals
        items={[
          { label: "Goats", value: String(filled.length) },
          { label: "Total weight", value: `${Math.round(kg * 10) / 10} kg` },
          { label: "Total cost", value: rupees(cost) },
          { label: "Average per kg", value: kg > 0 && cost > 0 ? rupees(cost / kg) : "—" },
        ]}
      />
      <div>
        <SubmitButton pendingText="Saving goats…">{filled.length > 1 ? `Save ${filled.length} goats` : "Save goats"}</SubmitButton>
      </div>
    </>
  );
}
