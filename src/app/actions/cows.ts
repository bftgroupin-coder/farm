"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthority } from "@/lib/auth";
import * as cows from "@/lib/data/cows";
import { todayISO } from "@/lib/dates";
import { currentPregnancy, owesCalfToSeller } from "@/lib/farm";
import { date, FormError, num, oneOf, optionalText, text } from "@/lib/form";
import { rupees } from "@/lib/format";
import {
  CALF_SEXES,
  COW_SOURCES,
  HEALTH_STATUSES,
  LACTATION_STATES,
  PAYMENT_STATES,
  type ActionState,
  type Cow,
  type Pregnancy,
} from "@/lib/types";
import { run } from "./run";

export async function addCow(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  let newId = "";
  const result = await run(async () => {
    const tag = text(fd, "tag", { required: true, max: 20 }).toUpperCase();
    const details = readDetails(fd);
    const origin = readOrigin(fd);
    const pregnancy = readPregnancy(fd);
    const cow: Cow = {
      id: randomUUID(),
      tag,
      ...details,
      ...origin,
      pregnancies: pregnancy ? [newPregnancy(pregnancy)] : undefined,
      createdAt: new Date().toISOString(),
    };
    // Leave optional fields out instead of storing them as null.
    for (const key of Object.keys(cow) as (keyof Cow)[]) if (cow[key] === undefined) delete cow[key];
    await cows.createCow(cow);
    newId = cow.id;
    return `${cow.name} (${cow.tag}) added.`;
  });
  if (result.ok) redirect(`/cows/${newId}`);
  return result;
}

export async function updateCow(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  const id = text(fd, "cowId", { required: true });
  const result = await run(async () => {
    const details = readDetails(fd);
    const origin = readOrigin(fd);
    const pregnancy = readPregnancy(fd);
    await cows.editCow(id, (cow) => {
      const current = currentPregnancy(cow);
      const pregnancies = [...(cow.pregnancies ?? [])];
      // A calf waiting to be sold blocks a new pregnancy; the form hides the question then.
      const locked = current?.stage === "born" || current?.stage === "offered";
      if (!locked && pregnancy) {
        if (current?.stage === "pregnant") pregnancies[pregnancies.length - 1] = { ...newPregnancy(pregnancy), id: current.id };
        else pregnancies.push(newPregnancy(pregnancy));
      } else if (!locked && pregnancy === null && current?.stage === "pregnant") {
        pregnancies.pop();
      }
      return { ...details, ...origin, pregnancies: pregnancies.length ? pregnancies : undefined };
    });
    return "Cow details updated.";
  });
  if (result.ok) redirect(returnTo(fd, id));
  return result;
}

/** Calf born: moves the current pregnancy on and updates the cow's last calving. */
export async function markCalfBorn(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const sex = oneOf(fd, "sex", CALF_SEXES);
    const born = date(fd, "bornOn", { required: true })!;
    if (born > todayISO()) throw new FormError("The birth date can't be in the future.");
    const cow = await cows.editCow(text(fd, "cowId", { required: true }), (cow) => {
      const pregnancies = withCurrent(cow, ["pregnant"], (p) => ({ ...p, stage: "born", calf: { sex, born } }));
      return { pregnancies, lastCalving: !cow.lastCalving || cow.lastCalving < born ? born : cow.lastCalving };
    });
    return `${cow.name}'s calf recorded.`;
  });
}

/** The calf has been offered to the seller who sold us the cow. */
export async function offerCalf(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const cow = await cows.editCow(text(fd, "cowId", { required: true }), (cow) => {
      if (!owesCalfToSeller(cow)) throw new FormError("This cow has no calf deal with a seller.");
      return { pregnancies: withCurrent(cow, ["born"], (p) => ({ ...p, stage: "offered", offeredOn: todayISO() })) };
    });
    return `Calf marked as offered to ${cow.seller}.`;
  });
}

/** Sell the calf. The sale is calf sale income in Profit & Loss. */
export async function sellCalf(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const toSeller = fd.get("buyer") !== "other";
    const otherName = text(fd, "buyerName", { max: 80 });
    const amount = num(fd, "calfPrice", { max: 1e8 });
    if (!amount) throw new FormError("Enter the calf price.");
    const payment = oneOf(fd, "payment", PAYMENT_STATES);
    const cow = await cows.editCow(text(fd, "cowId", { required: true }), (cow) => {
      const buyer = toSeller && owesCalfToSeller(cow) ? cow.seller! : otherName;
      if (!buyer) throw new FormError("Enter the buyer name.");
      const sale = { date: todayISO(), buyer, amount, payment, recordedBy: user.id };
      return { pregnancies: withCurrent(cow, ["born", "offered"], (p) => ({ ...p, stage: "sold", sale })) };
    });
    return `${cow.name}'s calf sold.`;
  });
}

/** Set a cow's price. An empty box clears it. */
export async function setCowPrice(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const price = num(fd, "price", { max: 1e8 });
    const cow = await cows.setPrice(text(fd, "cowId", { required: true }), price);
    if (price !== undefined) return `Price saved for ${cow.name}`;
    return cow.boughtPrice != null ? `${cow.name}'s price is back to the ${rupees(cow.boughtPrice)} paid for her` : `Price cleared for ${cow.name}`;
  });
}

export async function removeCow(fd: FormData) {
  await requireAuthority();
  await cows.removeCow(String(fd.get("cowId") ?? ""));
  revalidatePath("/", "layout");
  redirect("/cows");
}

/** Add a health record, or correct one when the form carries its `recordId`. */
export async function saveHealthRecord(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  const cowId = text(fd, "cowId", { required: true });
  const recordId = String(fd.get("recordId") ?? "");
  const result = await run(async () => {
    const day = date(fd, "date", { required: true })!;
    if (day > todayISO()) throw new FormError("The date can't be in the future.");
    const fields = { date: day, title: text(fd, "title", { required: true, max: 120 }), details: optionalText(fd, "details") };
    if (recordId) {
      await cows.updateHealthRecord(recordId, fields);
      return "Health record updated.";
    }
    await cows.addHealthRecord({ id: randomUUID(), cowId, date: fields.date, title: fields.title, ...withOptional("details", fields.details), createdBy: user.id });
    return "Health record added.";
  });
  // Close the edit form once the change is saved.
  if (result.ok && recordId) redirect(`/cows/${cowId}`);
  return result;
}

export async function deleteHealthRecord(fd: FormData) {
  await requireAuthority();
  await cows.removeHealthRecord(String(fd.get("recordId") ?? ""));
  revalidatePath("/", "layout");
}

/** Log a vaccination, or correct one when the form carries its `recordId`. */
export async function saveVaccination(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  const cowId = text(fd, "cowId", { required: true });
  const recordId = String(fd.get("recordId") ?? "");
  const result = await run(async () => {
    const given = date(fd, "date", { required: true })!;
    if (given > todayISO()) throw new FormError("The date given can't be in the future.");
    const nextDue = date(fd, "nextDue");
    if (nextDue && nextDue <= given) throw new FormError("Next due date must be after the date given.");
    const vaccine = text(fd, "vaccine", { required: true, max: 80 });
    if (recordId) {
      await cows.updateVaccination(recordId, { date: given, vaccine, nextDue });
      return "Vaccination updated.";
    }
    await cows.addVaccination({ id: randomUUID(), cowId, date: given, vaccine, ...withOptional("nextDue", nextDue), createdBy: user.id });
    return "Vaccination logged.";
  });
  if (result.ok && recordId) redirect(`/cows/${cowId}`);
  return result;
}

export async function deleteVaccination(fd: FormData) {
  await requireAuthority();
  await cows.removeVaccination(String(fd.get("recordId") ?? ""));
  revalidatePath("/", "layout");
}

/**
 * Take the current calf back one step, for a step recorded by mistake:
 * sold → born (or offered), offered → born, born → pregnant.
 */
export async function undoCalfStep(fd: FormData) {
  await requireAuthority();
  await cows.editCow(String(fd.get("cowId") ?? ""), (cow) => {
    const current = currentPregnancy(cow);
    if (!current || current.stage === "pregnant") return {};
    const p: Pregnancy = { ...current };
    if (p.stage === "sold") {
      delete p.sale;
      p.stage = p.offeredOn ? "offered" : "born";
    } else if (p.stage === "offered") {
      delete p.offeredOn;
      p.stage = "born";
    } else {
      // Not born after all: last calving goes back to the previous calf, if any.
      const born = p.calf?.born;
      delete p.calf;
      p.stage = "pregnant";
      const pregnancies = [...cow.pregnancies!.slice(0, -1), p];
      if (born && cow.lastCalving === born) {
        const earlier = pregnancies.map((x) => x.calf?.born).filter((d): d is string => !!d).sort().at(-1);
        return { pregnancies, lastCalving: earlier };
      }
      return { pregnancies };
    }
    return { pregnancies: [...cow.pregnancies!.slice(0, -1), p] };
  });
  revalidatePath("/", "layout");
}

/** The "Cow details" fields shared by the add and edit forms. */
function readDetails(fd: FormData) {
  return {
    name: text(fd, "name", { required: true, max: 60 }),
    breed: text(fd, "breed", { max: 60 }) || "Unknown",
    birthDate: date(fd, "birthDate"),
    shed: text(fd, "shed", { max: 40 }) || "—",
    health: oneOf(fd, "health", HEALTH_STATUSES),
    lactation: oneOf(fd, "lactation", LACTATION_STATES),
    avgMilk: num(fd, "avgMilk", { max: 100 }),
    lastCalving: date(fd, "lastCalving"),
    notes: optionalText(fd, "notes"),
  };
}

/** "Where did she come from?" A farm-born cow clears every seller field. */
function readOrigin(fd: FormData): Pick<Cow, "source" | "seller" | "sellerPhone" | "boughtOn" | "boughtPrice" | "sellBack" | "agreedCalfPrice"> {
  const source = oneOf(fd, "source", COW_SOURCES);
  if (source === "farm") {
    return { source, seller: undefined, sellerPhone: undefined, boughtOn: undefined, boughtPrice: undefined, sellBack: undefined, agreedCalfPrice: undefined };
  }
  const seller = text(fd, "seller", { max: 80 });
  if (!seller) throw new FormError("Enter who you bought her from.");
  const boughtOn = date(fd, "boughtOn");
  if (boughtOn && boughtOn > todayISO()) throw new FormError("The bought-on date can't be in the future.");
  const sellBack = fd.get("sellBack") !== "no";
  return {
    source,
    seller,
    sellerPhone: optionalText(fd, "sellerPhone", 20),
    boughtOn,
    boughtPrice: num(fd, "pricePaid", { max: 1e8 }),
    sellBack,
    agreedCalfPrice: sellBack ? num(fd, "agreedCalfPrice", { max: 1e8 }) || undefined : undefined,
  };
}

/**
 * The pregnancy question: the dates if she's pregnant, null if "No", and
 * undefined when the form didn't ask (a calf is still waiting to be sold).
 */
function readPregnancy(fd: FormData): Pick<Pregnancy, "inseminated" | "due"> | null | undefined {
  const answer = fd.get("pregnant");
  if (answer === null) return undefined;
  if (answer !== "yes") return null;
  const inseminated = date(fd, "inseminationDate");
  const due = date(fd, "expectedCalving");
  if (!due) throw new FormError("Enter the expected calving date.");
  if (inseminated && inseminated > todayISO()) throw new FormError("The insemination date can't be in the future.");
  if (inseminated && due <= inseminated) throw new FormError("Expected calving must be after the insemination date.");
  return { inseminated, due };
}

function newPregnancy(p: Pick<Pregnancy, "inseminated" | "due">): Pregnancy {
  return { id: randomUUID(), stage: "pregnant", due: p.due, ...withOptional("inseminated", p.inseminated) };
}

/** The cow's pregnancies with the current one changed, if it is at one of `stages`. */
function withCurrent(cow: Cow, stages: Pregnancy["stage"][], change: (p: Pregnancy) => Pregnancy): Pregnancy[] {
  const current = currentPregnancy(cow);
  if (!current || !stages.includes(current.stage)) throw new FormError("This calf has moved on already. Refresh the page.");
  return [...cow.pregnancies!.slice(0, -1), change(current)];
}

/** Where to go after saving the edit form: back to the cow's page. */
function returnTo(fd: FormData, cowId: string): string {
  const back = String(fd.get("returnTo") ?? "");
  return back.startsWith("/cows") && !back.startsWith("//") ? back : `/cows/${cowId}`;
}

function withOptional<K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, V>);
}
