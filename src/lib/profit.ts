import { addDays } from "./dates";
import type { Cow, Expense, ExpenseSection, Goat, SupplyRecord } from "./types";

/**
 * Profit & Loss by section, worked out from the records the other screens
 * keep. Money is counted in the month it changes hands, with one exception:
 * goats are bought to be resold, so a goat's purchase price counts in the
 * month it is sold ("Cost of goats sold"), matching the profit the Goats
 * screen shows per goat.
 *
 * Income
 *   Milk   milk supplied × rate, one line per buyer
 *   Cows   calf sales
 *   Goats  goat sales
 * Expenses
 *   each expense goes to its section; whole-farm ones are split across the
 *   three sections by headcount that month (milking cows → Milk, other cows →
 *   Cows, goats on the farm → Goats)
 *   Cows also carry cow purchases, Goats the cost of goats sold.
 */

export const SECTIONS = ["milk", "cows", "goats"] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_LABEL: Record<Section, string> = { milk: "Milk", cows: "Cows", goats: "Goats" };

export interface Ledger {
  cows: Cow[];
  goats: Goat[];
  supply: SupplyRecord[];
  expenses: Expense[];
}

export interface Line {
  name: string;
  amount: number;
}

export interface Totals {
  income: number;
  expense: number;
  profit: number;
}

export interface SectionResult extends Totals {
  incomeLines: Line[];
  expenseLines: Line[];
}

export interface MonthResult {
  /** "YYYY-MM" */
  month: string;
  sections: Record<Section, SectionResult>;
  total: Totals;
  /** How whole-farm costs were split this month (fractions summing to 1). */
  shares: Record<Section, number>;
}

/** "2026-11" → "2026-12" */
export function nextMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function prevMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** `count` months ending at `last`, oldest first. */
export function monthsEnding(last: string, count: number): string[] {
  const out = [last];
  while (out.length < count) out.unshift(prevMonth(out[0]!));
  return out;
}

export function margin(t: Totals): number | null {
  return t.income > 0 ? Math.round((t.profit / t.income) * 100) : null;
}

/** "62%", "−12%" (a real minus sign, like the money), or "—" with no income. */
export function marginText(t: Totals): string {
  const m = margin(t);
  return m == null ? "—" : `${m < 0 ? "−" : ""}${Math.abs(m)}%`;
}

/** Profit & Loss for one month. `today` caps the headcount date for the current month. */
export function monthResult(ledger: Ledger, month: string, today: string): MonthResult {
  const start = `${month}-01`;
  const monthEnd = addDays(`${nextMonth(month)}-01`, -1);
  const end = monthEnd < today ? monthEnd : today;
  const inMonth = (d: string | undefined) => !!d && d.slice(0, 7) === month;

  const income = blankLines();
  const expense = blankLines();

  for (const s of ledger.supply) if (inMonth(s.date)) add(income.milk, s.buyer, s.litres * s.rate);
  for (const c of ledger.cows) {
    for (const p of c.pregnancies ?? []) if (p.sale && inMonth(p.sale.date)) add(income.cows, "Calf sales", p.sale.amount);
    if (c.source === "bought" && c.boughtPrice && inMonth(c.boughtOn)) add(expense.cows, "Cow purchases", c.boughtPrice);
  }
  for (const g of ledger.goats) {
    if (!g.sale || !inMonth(g.sale.date)) continue;
    add(income.goats, "Goat sales", g.sale.amount);
    add(expense.goats, "Cost of goats sold", g.purchasePrice);
  }

  const shares = headcountShares(ledger, start, end);
  for (const e of ledger.expenses) {
    if (!inMonth(e.date)) continue;
    const section: ExpenseSection = e.section ?? "farm";
    if (section !== "farm") {
      add(expense[section], e.category, e.amount);
      continue;
    }
    const split = allocate(e.amount, SECTIONS.map((s) => shares[s]));
    SECTIONS.forEach((s, i) => add(expense[s], e.category, split[i]!));
  }

  const sections = Object.fromEntries(
    SECTIONS.map((s) => {
      const incomeLines = toLines(income[s]);
      const expenseLines = toLines(expense[s]);
      const inc = total(incomeLines);
      const exp = total(expenseLines);
      return [s, { income: inc, expense: exp, profit: inc - exp, incomeLines, expenseLines }];
    }),
  ) as Record<Section, SectionResult>;

  const inc = total(SECTIONS.map((s) => ({ name: s, amount: sections[s].income })));
  const exp = total(SECTIONS.map((s) => ({ name: s, amount: sections[s].expense })));
  return { month, sections, total: { income: inc, expense: exp, profit: inc - exp }, shares };
}

/**
 * Share of whole-farm costs per section: animals on the farm at `end`.
 * Cows count from the day they were bought (or born on the farm); cows
 * added without either date count as always here. Milking status is today's,
 * as the app keeps no history of it.
 */
function headcountShares(ledger: Ledger, start: string, end: string): Record<Section, number> {
  const cows = ledger.cows.filter((c) => {
    const arrived = c.source === "farm" ? c.birthDate : c.boughtOn;
    return !arrived || arrived <= end;
  });
  const counts: Record<Section, number> = {
    milk: cows.filter((c) => c.lactation === "Milking").length,
    cows: cows.filter((c) => c.lactation !== "Milking").length,
    goats: ledger.goats.filter((g) => g.purchaseDate <= end && (!g.sale || g.sale.date >= start)).length,
  };
  const all = counts.milk + counts.cows + counts.goats;
  // No animals at all: split evenly rather than dropping the cost.
  return Object.fromEntries(SECTIONS.map((s) => [s, all ? counts[s] / all : 1 / SECTIONS.length])) as Record<Section, number>;
}

/** Split an amount by weights in whole paise, so the parts add back up exactly. */
function allocate(amount: number, weights: number[]): number[] {
  const paise = Math.round(amount * 100);
  const raw = weights.map((w) => paise * w);
  const parts = raw.map(Math.floor);
  let left = paise - parts.reduce((a, b) => a + b, 0);
  const byRemainder = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of byRemainder) {
    if (left-- <= 0) break;
    parts[i]!++;
  }
  return parts.map((p) => p / 100);
}

function blankLines(): Record<Section, Map<string, number>> {
  return { milk: new Map(), cows: new Map(), goats: new Map() };
}

function add(lines: Map<string, number>, name: string, amount: number) {
  if (amount) lines.set(name, (lines.get(name) ?? 0) + amount);
}

/** Largest first, rounded to whole rupees. */
function toLines(lines: Map<string, number>): Line[] {
  return [...lines]
    .map(([name, amount]) => ({ name, amount: Math.round(amount) }))
    .filter((l) => l.amount !== 0)
    .sort((a, b) => b.amount - a.amount);
}

function total(lines: Line[]): number {
  return lines.reduce((a, l) => a + l.amount, 0);
}
