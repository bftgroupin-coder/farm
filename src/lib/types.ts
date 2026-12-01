export type Role = "authority" | "staff";

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  passwordHash: string;
  active: boolean;
  createdAt: string;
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
  /** Current asking / book value in rupees. Unset until the owner enters one. */
  price?: number;
  notes?: string;
  createdAt: string;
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

export const MILK_SESSIONS = ["Morning", "Evening"] as const;
export type MilkSession = (typeof MILK_SESSIONS)[number];

export interface MilkRecord {
  id: string;
  date: string;
  session: MilkSession;
  litres: number;
  fat?: number;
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

export const EXPENSE_CATEGORIES = [
  "Feed & fodder",
  "Veterinary & medicine",
  "Staff wages",
  "Electricity & water",
  "Repairs & maintenance",
  "Other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface Expense {
  id: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  bill?: { file: string; name: string; type: string };
  addedBy: string;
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
  users: User[];
  cows: Cow[];
  health: HealthRecord[];
  vaccinations: Vaccination[];
  goatBatches: GoatBatch[];
  goats: Goat[];
  milk: MilkRecord[];
  supply: SupplyRecord[];
  expenses: Expense[];
  routines: Routine[];
  taskDone: TaskDone[];
  activity: ActivityLog[];
}

export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}
