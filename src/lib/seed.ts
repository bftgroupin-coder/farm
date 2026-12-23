import "server-only";
import { randomUUID } from "node:crypto";
import { addDays, todayISO } from "./dates";
import { hashPassword } from "./password";
import { lastDayOf } from "./payroll";
import { monthsEnding } from "./profit";
import { GESTATION_DAYS, type Cow, type FarmData, type PaymentMode, type PaymentType, type Pregnancy, type Routine } from "./types";

const ROUTINES: Omit<Routine, "id">[] = [
  { title: "Morning milking", note: "All sheds · 06:00" },
  { title: "Milk supply to dairy", note: "Collection at 07:00" },
  { title: "Morning feeding", note: "Green fodder + concentrate" },
  { title: "Clean sheds", note: "Change bedding, wash floors" },
  { title: "Evening feeding", note: "Dry fodder + water check" },
  { title: "Evening milking", note: "All sheds · 17:00" },
];

/**
 * First-run data. With `demo` on, the farm starts with sample cows and a
 * week of records so every screen has something to show; otherwise only the
 * two starter accounts and the daily routine are created.
 */
export async function buildSeed(demo: boolean): Promise<FarmData> {
  const today = todayISO();
  const now = new Date().toISOString();
  const ownerId = randomUUID();
  const staffId = randomUUID();

  const data: FarmData = {
    version: 1,
    farmName: "BFT Farm",
    users: [
      { id: ownerId, username: "owner", name: "Farm Owner", role: "authority", passwordHash: await hashPassword("owner123"), active: true, createdAt: now },
      { id: staffId, username: "suresh", name: "Suresh M.", role: "staff", passwordHash: await hashPassword("staff123"), active: true, createdAt: now },
    ],
    cows: [],
    health: [],
    vaccinations: [],
    goatBatches: [],
    goatVaccinations: [],
    goats: [],
    milk: [],
    supply: [],
    expenses: [],
    routines: ROUTINES.map((r) => ({ id: randomUUID(), ...r })),
    taskDone: [],
    activity: [],
    staff: [],
    salaryPayments: [],
    staffDays: [],
  };

  if (!demo) return data;

  const cow = (c: Omit<Cow, "id" | "createdAt">): Cow => ({ id: randomUUID(), createdAt: now, ...c });
  data.cows = [
    cow({ tag: "C-003", name: "Gauri", breed: "Gir", birthDate: addDays(today, -1850), shed: "Shed A", health: "Healthy", lactation: "Milking", avgMilk: 11.2, lastCalving: addDays(today, -240) }),
    cow({ tag: "C-008", name: "Nandini", breed: "HF Cross", birthDate: addDays(today, -2200), shed: "Shed A", health: "Healthy", lactation: "Milking", avgMilk: 9.8, lastCalving: addDays(today, -300) }),
    cow({ tag: "C-014", name: "Lakshmi", breed: "Jersey", birthDate: addDays(today, -1500), shed: "Shed B", health: "Under treatment", lactation: "Milking", avgMilk: 7.5, lastCalving: addDays(today, -130) }),
    cow({ tag: "C-019", name: "Sundari", breed: "Sahiwal", birthDate: addDays(today, -2600), shed: "Shed B", health: "Healthy", lactation: "Dry", lastCalving: addDays(today, -400) }),
    cow({ tag: "C-022", name: "Kamdhenu", breed: "HF Cross", birthDate: addDays(today, -1100), shed: "Shed A", health: "Healthy", lactation: "Milking", avgMilk: 14.1, lastCalving: addDays(today, -100) }),
    cow({ tag: "C-027", name: "Ganga", breed: "Gir", birthDate: addDays(today, -1800), shed: "Shed A", health: "Healthy", lactation: "Milking", avgMilk: 10.4, lastCalving: addDays(today, -220) }),
    cow({ tag: "C-031", name: "Kaveri", breed: "Jersey", birthDate: addDays(today, -1450), shed: "Shed B", health: "Healthy", lactation: "Milking", avgMilk: 12.0, lastCalving: addDays(today, -190) }),
    cow({ tag: "C-036", name: "Radha", breed: "Sahiwal", birthDate: addDays(today, -800), shed: "Shed B", health: "Healthy", lactation: "Heifer" }),
  ];
  const byTag = (t: string) => data.cows.find((c) => c.tag === t)!.id;
  const prices: Record<string, number> = { "C-003": 72000, "C-008": 65000, "C-014": 48000, "C-022": 85000, "C-027": 70000, "C-031": 55000 };
  for (const c of data.cows) if (prices[c.tag]) c.price = prices[c.tag];

  // Where each cow came from, and one cow at every calf stage.
  const origin = (tag: string, o: Partial<Cow>) => Object.assign(data.cows.find((c) => c.tag === tag)!, o);
  const bought = (seller: string, daysAgo: number, paid: number, agreedCalfPrice?: number): Partial<Cow> => ({
    source: "bought", seller, boughtOn: addDays(today, -daysAgo), boughtPrice: paid, sellBack: true, ...(agreedCalfPrice ? { agreedCalfPrice } : {}),
  });
  const pregnancy = (due: number, rest: Partial<Pregnancy> = {}): Pregnancy[] => [
    { id: randomUUID(), stage: "pregnant", inseminated: addDays(today, due - GESTATION_DAYS), due: addDays(today, due), ...rest },
  ];
  origin("C-003", { ...bought("Suresh M.", 840, 62000, 15000), pregnancies: pregnancy(67) });
  origin("C-008", { ...bought("Venkatesh R.", 640, 58000), pregnancies: pregnancy(56) });
  origin("C-014", { ...bought("Ramesh K.", 660, 45000, 12000), pregnancies: pregnancy(-129, { stage: "born", calf: { sex: "Female", born: addDays(today, -130) } }) });
  origin("C-019", { ...bought("Ramesh K.", 700, 50000, 13000), pregnancies: pregnancy(17) });
  origin("C-022", {
    ...bought("Suresh M.", 550, 70000, 10000),
    pregnancies: pregnancy(-99, { stage: "offered", calf: { sex: "Male", born: addDays(today, -100) }, offeredOn: addDays(today, -7) }),
  });
  origin("C-027", bought("Venkatesh R.", 515, 60000));
  origin("C-031", {
    ...bought("Anil D.", 400, 52000, 14000),
    pregnancies: pregnancy(-189, {
      stage: "sold",
      calf: { sex: "Female", born: addDays(today, -190) },
      offeredOn: addDays(today, -175),
      sale: { date: addDays(today, -160), buyer: "Anil D.", amount: 14000, payment: "Received", recordedBy: ownerId },
    }),
  });
  origin("C-036", { source: "farm" });

  for (const c of data.cows) {
    data.vaccinations.push(
      { id: randomUUID(), cowId: c.id, date: addDays(today, -160), vaccine: "HS (Haemorrhagic Septicaemia)", nextDue: addDays(today, 205), createdBy: ownerId },
      { id: randomUUID(), cowId: c.id, date: addDays(today, -175), vaccine: "FMD (Foot & Mouth)", nextDue: c.tag === "C-027" ? addDays(today, 1) : c.tag === "C-031" ? addDays(today, 3) : addDays(today, 120), createdBy: ownerId },
    );
    data.health.push({ id: randomUUID(), cowId: c.id, date: addDays(today, -48), title: "Routine check-up", details: "Normal", createdBy: ownerId });
  }
  data.health.push({ id: randomUUID(), cowId: byTag("C-014"), date: addDays(today, -2), title: "Mastitis — under treatment", details: "Antibiotic course, 5 days", createdBy: ownerId });

  // Two batches, bought on different days: G006 (Batch 1) is sold, G001–G005 (Batch 2) are still on the farm.
  const batch = (name: string, daysAgo: number) => {
    const b = { id: randomUUID(), name, purchaseDate: addDays(today, -daysAgo), seller: "Weekly market", createdBy: ownerId, createdAt: now };
    data.goatBatches.push(b);
    return b;
  };
  const goat = (b: { id: string; purchaseDate: string }, tag: string, purchaseWeight: number, purchasePrice: number) =>
    data.goats.push({ id: randomUUID(), batchId: b.id, tag, purchaseDate: b.purchaseDate, purchaseWeight, purchasePrice, seller: "Weekly market", createdBy: ownerId, createdAt: now });
  const b1 = batch("Batch 1", 120);
  const b2 = batch("Batch 2", 75);
  goat(b2, "G001", 15, 2500);
  goat(b2, "G002", 18, 2800);
  goat(b2, "G003", 20, 3000);
  goat(b2, "G004", 12, 2200);
  goat(b2, "G005", 25, 3500);
  goat(b1, "G006", 16, 2600);
  data.goats.at(-1)!.sale = { date: addDays(today, -10), weight: 23, amount: 4600, buyer: "Local trader", recordedBy: ownerId };

  const yields = [[210, 162], [212, 168], [205, 160], [220, 170], [216, 168], [218, 177], [214, 172]];
  yields.forEach(([am, pm], i) => {
    const date = addDays(today, i - 6);
    data.milk.push(
      { id: randomUUID(), date, session: "Morning", litres: am!, fat: 4.1, snf: 8.5, recordedBy: staffId },
      { id: randomUUID(), date, session: "Evening", litres: pm!, fat: 4.3, snf: 8.6, recordedBy: staffId },
    );
    data.supply.push({ id: randomUUID(), date, buyer: "Dairy collection centre", litres: am! + pm! - 22, rate: 44, recordedBy: staffId });
  });

  // Five earlier months of milk supply, so Profit & Loss has a trend to show.
  for (let daysAgo = 7; daysAgo <= 155; daysAgo++) {
    const date = addDays(today, -daysAgo);
    const am = 200 + ((daysAgo * 7) % 19);
    const pm = 158 + ((daysAgo * 5) % 15);
    data.milk.push(
      { id: randomUUID(), date, session: "Morning", litres: am, fat: 4.1, snf: 8.5, recordedBy: staffId },
      { id: randomUUID(), date, session: "Evening", litres: pm, fat: 4.3, snf: 8.6, recordedBy: staffId },
    );
    data.supply.push({ id: randomUUID(), date, buyer: "Dairy collection centre", litres: am + pm - 22, rate: daysAgo > 90 ? 42 : 44, recordedBy: staffId });
  }

  type Category = FarmData["expenses"][number]["category"];
  type Section = NonNullable<FarmData["expenses"][number]["section"]>;
  const exp = (daysAgo: number, category: Category, section: Section, description: string, amount: number) =>
    data.expenses.push({ id: randomUUID(), date: addDays(today, -daysAgo), category, section, description, amount, addedBy: ownerId });
  exp(0, "Feed & fodder", "milk", "Cattle feed — 20 bags", 8600);
  exp(0, "Veterinary & medicine", "milk", "Antibiotics for C-014", 1850);
  exp(1, "Feed & fodder", "milk", "Green fodder — 1 tonne", 4500);
  exp(2, "Electricity & water", "farm", "Electricity bill", 7300);
  exp(4, "Feed & fodder", "goats", "Goat feed — 4 bags", 3200);
  exp(5, "Repairs & maintenance", "milk", "Milking machine service", 2000);
  // The same monthly running costs in the five months before.
  for (let m = 1; m <= 5; m++) {
    const d = m * 30;
    exp(d + 1, "Feed & fodder", "milk", "Cattle feed — monthly", 96000 + m * 900);
    exp(d + 2, "Feed & fodder", "cows", "Feed for dry cows & heifer", 14000);
    exp(d + 3, "Feed & fodder", "goats", "Goat feed — monthly", 9500);
    exp(d + 5, "Electricity & water", "farm", "Electricity bill", 7000 + m * 100);
    exp(d + 6, "Veterinary & medicine", "cows", "Vet visit", 2500);
  }

  // The payroll: five months paid in full, and this month an advance and one salary so far.
  const member = (name: string, job: string, salary: number, userId?: string) => {
    // On the payroll for a year, so the earlier months show their pay.
    const m = { id: randomUUID(), name, job, salary, active: true, ...(userId ? { userId } : {}), createdAt: `${addDays(today, -365)}T00:00:00.000Z` };
    data.staff.push(m);
    return m;
  };
  const suresh = member("Suresh M.", "Milking & milk supply", 18000, staffId);
  const ravi = member("Ravi K.", "Feeding & cleaning", 16000);
  const anita = member("Anita P.", "Animal care & medicine", 20000);
  const pay = (m: { id: string; name: string }, date: string, type: PaymentType, mode: PaymentMode, amount: number, note?: string) => {
    const id = randomUUID();
    const expenseId = randomUUID();
    data.salaryPayments.push({ id, staffId: m.id, date, type, mode, amount, ...(note ? { note } : {}), expenseId, recordedBy: ownerId, createdAt: now });
    data.expenses.push({ id: expenseId, date, category: "Staff wages", section: "farm", description: `${type} — ${m.name}`, amount, addedBy: ownerId, addedAt: now, salaryPaymentId: id });
  };
  const thisMonth = today.slice(0, 7);
  /** Last day of the month `back` months ago. */
  const monthEnd = (back: number) => lastDayOf(monthsEnding(thisMonth, back + 1)[0]!);
  for (let back = 1; back <= 5; back++) {
    const end = monthEnd(back);
    pay(suresh, addDays(end, -15), "Advance", "Cash", 3000);
    pay(suresh, end, "Salary", "UPI", 15000);
    pay(ravi, end, "Salary", "Cash", 16000);
    pay(anita, end, "Salary", "Bank transfer", 20000);
  }
  pay(anita, addDays(monthEnd(2), -3), "Bonus", "Cash", 2000, "Festival");
  pay(suresh, `${thisMonth}-01`, "Advance", "Cash", 5000, "Family function");
  pay(ravi, `${thisMonth}-01`, "Salary", "Cash", 16000);

  data.activity.push(
    { id: randomUUID(), date: today, time: "06:30", userId: staffId, type: "Milk supply", quantity: "190 L", notes: "Morning collection", seen: false },
    { id: randomUUID(), date: today, time: "07:05", userId: staffId, type: "Feeding", quantity: "320 kg", notes: "Green fodder + concentrate", seen: false },
  );
  data.taskDone.push(
    { date: today, routineId: data.routines[0]!.id, userId: staffId, at: now },
    { date: today, routineId: data.routines[1]!.id, userId: staffId, at: now },
  );

  return data;
}
