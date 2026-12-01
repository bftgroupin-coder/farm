import "server-only";
import { randomUUID } from "node:crypto";
import { addDays, todayISO } from "./dates";
import { hashPassword } from "./password";
import type { Cow, FarmData, Routine } from "./types";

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
    farmName: "My Farm",
    users: [
      { id: ownerId, username: "owner", name: "Farm Owner", role: "authority", passwordHash: await hashPassword("owner123"), active: true, createdAt: now },
      { id: staffId, username: "suresh", name: "Suresh M.", role: "staff", passwordHash: await hashPassword("staff123"), active: true, createdAt: now },
    ],
    cows: [],
    health: [],
    vaccinations: [],
    goatBatches: [],
    goats: [],
    milk: [],
    supply: [],
    expenses: [],
    routines: ROUTINES.map((r) => ({ id: randomUUID(), ...r })),
    taskDone: [],
    activity: [],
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
      { id: randomUUID(), date, session: "Morning", litres: am!, fat: 4.1, recordedBy: staffId },
      { id: randomUUID(), date, session: "Evening", litres: pm!, fat: 4.3, recordedBy: staffId },
    );
    data.supply.push({ id: randomUUID(), date, buyer: "Dairy collection centre", litres: am! + pm! - 22, rate: 44, recordedBy: staffId });
  });

  const exp = (daysAgo: number, category: FarmData["expenses"][number]["category"], description: string, amount: number) =>
    data.expenses.push({ id: randomUUID(), date: addDays(today, -daysAgo), category, description, amount, addedBy: ownerId });
  exp(0, "Feed & fodder", "Cattle feed — 20 bags", 8600);
  exp(0, "Veterinary & medicine", "Antibiotics for C-014", 1850);
  exp(1, "Feed & fodder", "Green fodder — 1 tonne", 4500);
  exp(2, "Electricity & water", "Electricity bill", 7300);
  exp(4, "Feed & fodder", "Mineral mixture", 3200);
  exp(5, "Repairs & maintenance", "Milking machine service", 2000);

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
