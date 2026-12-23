import type { FarmOptions } from "./options";

export type Role = "authority" | "staff";

export interface User {
  id: string;
  username: string;
  name: string;
  /** The owner's email, where Forgot password sends the reset link (lowercase). */
  email?: string;
  role: Role;
  passwordHash: string;
  active: boolean;
  createdAt: string;
  /** Forgot password: SHA-256 of the emailed reset token, and when it expires (ISO). */
  resetTokenHash?: string;
  resetExpires?: string;
  /** When the last reset email was sent (ISO), to stop repeated sends. */
  resetRequestedAt?: string;
}

/** The safe subset of a user that pages and client components may see. */
export interface SessionUser {
  id: string;
  name: string;
  username: string;
  role: Role;
}

export const HEALTH_STATUSES = ["Healthy", "Sick", "Under treatment"] as const;
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

export const LACTATION_STATES = ["Milking", "Dry", "Heifer"] as const;
export type Lactation = (typeof LACTATION_STATES)[number];

export interface Cow {
  id: string;
  tag: string;
  name: string;
  breed: string;
  birthDate?: string;
  shed: string;
  health: HealthStatus;
  lactation: Lactation;
  avgMilk?: number;
  lastCalving?: string;
  /** Current asking / book value in rupees. Unset means the price paid (see `cowPrice`). */
  price?: number;
  notes?: string;
  /** Where she came from. Unset for cows added before this was asked. */
  source?: CowSource;
  /** Who sold her to us (bought cows only). */
  seller?: string;
  sellerPhone?: string;
  boughtOn?: string;
  boughtPrice?: number;
  /** Bought cows only: the seller gets first claim on her calves. */
  sellBack?: boolean;
  /** Price agreed with the seller for a calf, if any. */
  agreedCalfPrice?: number;
  /** Every pregnancy, oldest first. The last one is the current one. */
  pregnancies?: Pregnancy[];
  createdAt: string;
}

export const COW_SOURCES = ["bought", "farm"] as const;
export type CowSource = (typeof COW_SOURCES)[number];

/** Average cow gestation: insemination to calving is about 9 months 10 days. */
export const GESTATION_DAYS = 283;

/** A pregnancy moves pregnant → born → (offered to the seller) → sold. */
export const CALF_STAGES = ["pregnant", "born", "offered", "sold"] as const;
export type CalfStage = (typeof CALF_STAGES)[number];

export const CALF_SEXES = ["Female", "Male"] as const;
export type CalfSex = (typeof CALF_SEXES)[number];

export const PAYMENT_STATES = ["Received", "Pending"] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];

export interface Pregnancy {
  id: string;
  stage: CalfStage;
  /** Insemination date. */
  inseminated?: string;
  /** Expected calving date. */
  due: string;
  calf?: { sex: CalfSex; born: string };
  offeredOn?: string;
  /** Calf sale income, counted in Profit & Loss. */
  sale?: CalfSale;
}

export interface CalfSale {
  date: string;
  buyer: string;
  amount: number;
  payment: PaymentState;
  recordedBy: string;
}

export interface HealthRecord {
  id: string;
  cowId: string;
  date: string;
  title: string;
  details?: string;
  createdBy: string;
}

export interface Vaccination {
  id: string;
  cowId: string;
  date: string;
  vaccine: string;
  nextDue?: string;
  createdBy: string;
}

/** Goats bought together on one day. Each goat belongs to exactly one batch. */
export interface GoatBatch {
  id: string;
  name: string;
  purchaseDate: string;
  seller?: string;
  createdBy: string;
  createdAt: string;
}

/** A goat bought to be fattened and sold. Weights are in kg, money in rupees. */
export interface Goat {
  id: string;
  /** The batch it was bought in. */
  batchId: string;
  tag: string;
  purchaseDate: string;
  purchaseWeight: number;
  purchasePrice: number;
  seller?: string;
  sale?: GoatSale;
  createdBy: string;
  createdAt: string;
}

export interface GoatSale {
  date: string;
  weight: number;
  amount: number;
  buyer?: string;
  recordedBy: string;
}

/** Vaccines (and deworming) the form suggests; any other name can be typed. */
export const GOAT_VACCINES = ["PPR", "Enterotoxaemia (ET)", "Goat pox", "FMD", "Deworming"] as const;

/**
 * One dose for a batch: planned ahead (`due`), given (`given`), or a planned
 * dose that was then given (both). Given goats are listed by id; `batchSize`
 * is how many goats were in the batch that day, for "48 of 52".
 */
export interface GoatVaccination {
  id: string;
  batchId: string;
  vaccine: string;
  due?: string;
  given?: GoatDose;
  createdBy: string;
  createdAt: string;
}

export interface GoatDose {
  date: string;
  goatIds: string[];
  batchSize: number;
  /** Vet or staff member who gave it. */
  by?: string;
  cost?: number;
  /** The linked "Veterinary & medicine" expense, when there was a cost. */
  expenseId?: string;
  recordedBy: string;
}

export const MILK_SESSIONS =["Morning", "Evening"] as const;
export type MilkSession = (typeof MILK_SESSIONS)[number];

export interface MilkRecord {
  id: string;
  date: string;
  session: MilkSession;
  litres: number;
  fat?: number;
  /** Solids-not-fat %, from the milk test like fat. */
  snf?: number;
  recordedBy: string;
}

export interface SupplyRecord {
  id: string;
  date: string;
  buyer: string;
  litres: number;
  rate: number;
  recordedBy: string;
}

/** The starting categories. The owner can change the list on Settings (see options.ts). */
export const EXPENSE_CATEGORIES = [
  "Feed & fodder",
  "Veterinary & medicine",
  "Staff wages",
  "Electricity & water",
  "Repairs & maintenance",
  "Other",
] as const;
export type ExpenseCategory = string;

/**
 * Which part of the farm an expense is for, so Profit & Loss can show each
 * section's profit. "farm" costs (electricity, shared wages) are split across
 * milk, cows and goats by headcount.
 */
export const EXPENSE_SECTIONS = ["milk", "cows", "goats", "farm"] as const;
export type ExpenseSection = (typeof EXPENSE_SECTIONS)[number];
export const EXPENSE_SECTION_LABEL: Record<ExpenseSection, string> = { milk: "Milk", cows: "Cows", goats: "Goats", farm: "Whole farm" };

export interface Expense {
  id: string;
  date: string;
  category: ExpenseCategory;
  /** Unset on expenses added before sections existed: counts as "farm". */
  section?: ExpenseSection;
  description: string;
  amount: number;
  bill?: { file: string; name: string; type: string };
  addedBy: string;
  /** When it was entered (ISO time). Unset on older expenses. */
  addedAt?: string;
  /** Set on the "Staff wages" expense a salary payment creates; the two are deleted together. */
  salaryPaymentId?: string;
  /** Set on the expense a goat vaccination's cost creates. Deleting the expense clears that cost. */
  goatVaccinationId?: string;
}

/** Someone on the payroll. They don't need a login; `userId` links one if they have it. */
export interface StaffMember {
  id: string;
  name: string;
  /** What they do, e.g. "Milking & milk supply". */
  job?: string;
  /** Monthly salary in rupees. */
  salary: number;
  /** False once they have left: hidden from months with no payments to them. Months before they were added don't list them either. */
  active: boolean;
  userId?: string;
  createdAt: string;
}

export const PAYMENT_TYPES = ["Advance", "Salary", "Bonus"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

/** The starting payment modes. The owner can change the list on Settings. */
export const PAYMENT_MODES = ["Cash", "UPI", "Bank transfer"] as const;
export type PaymentMode = string;

/** Money paid to a staff member. Counts toward the month of its date. */
export interface SalaryPayment {
  id: string;
  staffId: string;
  date: string;
  type: PaymentType;
  mode: PaymentMode;
  amount: number;
  note?: string;
  /** The linked "Staff wages" expense. */
  expenseId: string;
  recordedBy: string;
  createdAt: string;
}

/** Days present the owner entered for one person in one month ("YYYY-MM"). */
export interface StaffDays {
  staffId: string;
  month: string;
  days: number;
}

/** A task that appears on the staff checklist every day. */
export interface Routine {
  id: string;
  title: string;
  note?: string;
}

export interface TaskDone {
  date: string;
  routineId: string;
  userId: string;
  at: string;
}

export const ACTIVITY_TYPES = [
  "Milking",
  "Feeding",
  "Cleaning",
  "Medicine / treatment",
  "Milk supply",
  "Other",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface ActivityLog {
  id: string;
  date: string;
  time: string;
  userId: string;
  type: ActivityType;
  cowTag?: string;
  quantity?: string;
  notes?: string;
  seen: boolean;
}

export interface FarmData {
  version: 1;
  farmName: string;
  /** Settings page choices; missing ones use DEFAULT_OPTIONS. */
  options?: Partial<FarmOptions>;
  users: User[];
  cows: Cow[];
  health: HealthRecord[];
  vaccinations: Vaccination[];
  goatBatches: GoatBatch[];
  goats: Goat[];
  goatVaccinations: GoatVaccination[];
  milk: MilkRecord[];
  supply: SupplyRecord[];
  expenses: Expense[];
  routines: Routine[];
  taskDone: TaskDone[];
  activity: ActivityLog[];
  staff: StaffMember[];
  salaryPayments: SalaryPayment[];
  staffDays: StaffDays[];
}

export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}
