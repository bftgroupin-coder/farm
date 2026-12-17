import { EXPENSE_CATEGORIES, PAYMENT_MODES } from "./types";

/**
 * Farm settings the owner can change on the Settings page: the choices the
 * forms offer and a few numbers. Saved values are merged over the defaults,
 * so a farm that never opened Settings behaves exactly as before.
 *
 * Lists the app's logic depends on (health status, milking state, morning /
 * evening, payment type, expense section) are fixed and not in here.
 */
export interface FarmOptions {
  breeds: string[];
  sheds: string[];
  cowVaccines: string[];
  goatVaccines: string[];
  expenseCategories: string[];
  paymentModes: string[];
  milkBuyers: string[];
  /** Insemination to calving, used to suggest the due date. */
  gestationDays: number;
  /** A cow's vaccine shows as due this many days ahead. */
  cowVaccineDueDays: number;
  /** A goat batch's planned dose shows as due this many days ahead. */
  goatVaccineDueDays: number;
}

export const DEFAULT_OPTIONS: FarmOptions = {
  breeds: ["Gir", "Jersey", "HF Cross", "Sahiwal", "Red Sindhi"],
  sheds: [],
  cowVaccines: [
    "FMD (Foot & Mouth)",
    "HS (Haemorrhagic Septicaemia)",
    "BQ (Black Quarter)",
    "Brucellosis",
    "LSD (Lumpy Skin Disease)",
    "Theileriosis",
    "Anthrax",
  ],
  goatVaccines: ["PPR", "Enterotoxaemia (ET)", "Goat pox", "FMD", "Deworming"],
  expenseCategories: [...EXPENSE_CATEGORIES],
  paymentModes: [...PAYMENT_MODES],
  milkBuyers: [],
  gestationDays: 283,
  cowVaccineDueDays: 7,
  goatVaccineDueDays: 7,
};

/** Categories the app files expenses under by itself (salary, goat vaccine costs): they can't be removed. */
export const LOCKED_EXPENSE_CATEGORIES = ["Staff wages", "Veterinary & medicine"];

export type ListKey = { [K in keyof FarmOptions]: FarmOptions[K] extends string[] ? K : never }[keyof FarmOptions];
export type NumberKey = { [K in keyof FarmOptions]: FarmOptions[K] extends number ? K : never }[keyof FarmOptions];

/** The editable lists, in the order the Settings page shows them. */
export const LISTS: { key: ListKey; label: string; hint: string; locked?: string[]; required?: boolean }[] = [
  { key: "breeds", label: "Cow breeds", hint: "Suggested in the Breed box when adding or editing a cow." },
  { key: "sheds", label: "Sheds", hint: "Suggested in the Shed box. Sheds already used by a cow are suggested too." },
  { key: "cowVaccines", label: "Cow vaccines", hint: "Suggested when logging a cow's vaccination." },
  { key: "goatVaccines", label: "Goat vaccines", hint: "Suggested on Goat Vaccination." },
  {
    key: "expenseCategories",
    label: "Expense categories",
    hint: "The Category dropdown on Expenses. Staff wages and Veterinary & medicine are used by salary payments and goat vaccine costs, so they stay.",
    locked: LOCKED_EXPENSE_CATEGORIES,
    required: true,
  },
  { key: "paymentModes", label: "Payment modes", hint: "How staff are paid, on Staff Salary.", required: true },
  { key: "milkBuyers", label: "Milk buyers", hint: "Suggested in the Buyer box on Milk Production, with buyers you've already supplied." },
];

/** The numbers, with the range each may take. */
export const NUMBERS: { key: NumberKey; label: string; hint: string; unit: string; min: number; max: number }[] = [
  { key: "gestationDays", label: "Pregnancy length", hint: "Days from insemination to calving, used to work out the due date.", unit: "days", min: 200, max: 400 },
  { key: "cowVaccineDueDays", label: "Cow vaccine reminder", hint: "Show a cow's vaccine as due this many days before the date.", unit: "days ahead", min: 0, max: 60 },
  { key: "goatVaccineDueDays", label: "Goat vaccine reminder", hint: "Show a planned goat dose as due this many days before the date.", unit: "days ahead", min: 0, max: 60 },
];

export const MAX_LIST_ITEMS = 60;
export const MAX_ITEM_LENGTH = 60;

/** Saved values over the defaults. */
export function withDefaults(saved: Partial<FarmOptions> | undefined): FarmOptions {
  const out = { ...DEFAULT_OPTIONS };
  for (const key of Object.keys(DEFAULT_OPTIONS) as (keyof FarmOptions)[]) {
    const v = saved?.[key];
    if (v !== undefined) (out as Record<string, unknown>)[key] = v;
  }
  return out;
}

/** Unique, non-empty, case-insensitively de-duplicated, first spelling kept. */
export function cleanList(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const v = raw.trim().replace(/\s+/g, " ");
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

/** `first` then any of `more` not already in it (case-insensitive). */
export function mergeLists(first: string[], more: string[]): string[] {
  return cleanList([...first, ...more]);
}
