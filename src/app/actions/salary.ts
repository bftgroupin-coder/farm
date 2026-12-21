"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthority } from "@/lib/auth";
import * as staff from "@/lib/data/staff";
import { todayISO } from "@/lib/dates";
import { date, FormError, num, oneOf, optionalText, text } from "@/lib/form";
import { rupees } from "@/lib/format";
import { balanceFor, daysSoFar, lastDayOf } from "@/lib/payroll";
import { PAYMENT_MODES, PAYMENT_TYPES, type ActionState, type PaymentMode, type SalaryPayment, type StaffMember } from "@/lib/types";
import { run } from "./run";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function addStaffMember(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  const result = await run(async () => {
    const fields = readStaff(fd);
    await staff.createStaff({ id: randomUUID(), ...fields, active: true, createdAt: new Date().toISOString() });
    return `${fields.name} added to the payroll.`;
  });
  if (result.ok) redirect(returnTo(fd));
  return result;
}

export async function updateStaffMember(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  const result = await run(async () => {
    await staff.updateStaff(text(fd, "id", { required: true }), { ...readStaff(fd), active: fd.get("left") !== "on" });
    return "Staff details saved.";
  });
  if (result.ok) redirect(returnTo(fd));
  return result;
}

/** Remove someone added by mistake. Refused while they have payments. */
export async function removeStaffMember(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  const result = await run(async () => {
    const m = await staff.removeStaff(text(fd, "id", { required: true }));
    return m ? `${m.name} removed from the payroll.` : "Removed.";
  });
  if (result.ok) redirect(returnTo(fd));
  return result;
}

/** Days present for one person in one month, as the owner counts them. */
export async function setStaffDays(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const month = monthOf(fd);
    const max = daysSoFar(month, todayISO());
    const days = num(fd, "days", { required: true, max })!;
    if (!Number.isInteger(days)) throw new FormError("Enter whole days.");
    await staff.setDays({ staffId: text(fd, "staffId", { required: true }), month, days });
    return "Days saved.";
  });
}

/** Advance, salary or bonus from the "Record payment" form. */
export async function recordSalaryPayment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const type = oneOf(fd, "type", PAYMENT_TYPES);
    const day = date(fd, "date", { required: true })!;
    if (day > todayISO()) throw new FormError("The payment date can't be in the future.");
    const member = await findMember(text(fd, "staffId", { required: true }));
    // An empty salary amount means "pay what's left".
    const typed = num(fd, "amount", { min: 1, max: 1e8 });
    if (typed === undefined && type !== "Salary") throw new FormError("Enter the amount.");
    const payment = await save(member, {
      type,
      date: day,
      mode: oneOf(fd, "mode", PAYMENT_MODES),
      amount: typed,
      note: optionalText(fd, "note", 160),
      recordedBy: user.id,
    });
    return `${type} of ${rupees(payment.amount)} saved for ${member.name.replace(/\.?$/, ".")}`;
  });
}

/** The "Pay ₹…" button: pays the month's balance in one go, the same way as last time (or cash). */
export async function payBalance(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAuthority();
  return run(async () => {
    const month = monthOf(fd);
    const today = todayISO();
    const member = await findMember(text(fd, "staffId", { required: true }));
    const last = (await staff.listPayments()).find((p) => p.staffId === member.id);
    const payment = await save(member, {
      type: "Salary",
      date: month === today.slice(0, 7) ? today : lastDayOf(month),
      mode: last?.mode ?? "Cash",
      recordedBy: user.id,
    });
    return `${rupees(payment.amount)} salary paid to ${member.name} (${payment.mode}).`;
  });
}

/** Correct a payment (date, type, mode, amount, note). Its "Staff wages" expense follows. */
export async function updateSalaryPayment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const id = text(fd, "id", { required: true });
    const type = oneOf(fd, "type", PAYMENT_TYPES);
    const day = date(fd, "date", { required: true })!;
    if (day > todayISO()) throw new FormError("The payment date can't be in the future.");
    const mode = oneOf(fd, "mode", PAYMENT_MODES);
    const amount = num(fd, "amount", { required: true, min: 1, max: 1e8 })!;
    const note = optionalText(fd, "note", 160);
    const members = await staff.listStaff();

    const saved = await staff.updatePayment(id, (current, others) => {
      const member = members.find((m) => m.id === current.staffId);
      if (!member) throw new FormError("That staff member no longer exists.");
      if (type !== "Bonus") {
        const balance = balanceFor(member, others, day.slice(0, 7));
        if (amount > balance) throw new FormError(`${member.name} has ${rupees(balance)} left to pay for that month.`);
      }
      const payment: SalaryPayment = { ...current, date: day, type, mode, amount };
      if (note) payment.note = note;
      else delete payment.note;
      return { payment, description: `${type} — ${member.name}` };
    });
    return `${saved.type} of ${rupees(saved.amount)} updated.`;
  });
}

export async function deleteSalaryPayment(fd: FormData) {
  await requireAuthority();
  await staff.removePayment(String(fd.get("id") ?? ""));
  revalidatePath("/", "layout");
}

type NewPayment = Pick<SalaryPayment, "type" | "date" | "recordedBy"> & { mode: PaymentMode; amount?: number; note?: string };

/**
 * Save a payment with its "Staff wages" expense. Advances and salary can't
 * go past what is owed that month; an amount left out pays the balance.
 */
async function save(member: StaffMember, p: NewPayment): Promise<SalaryPayment> {
  const month = p.date.slice(0, 7);
  const now = new Date().toISOString();
  return staff.recordPayment(member.id, (payments) => {
    let amount = p.amount;
    if (p.type !== "Bonus") {
      const balance = balanceFor(member, payments, month);
      if (amount === undefined) {
        if (balance === 0) throw new FormError(`${member.name} is already paid in full for this month.`);
        amount = balance;
      } else if (amount > balance) {
        throw new FormError(`${member.name} has ${rupees(balance)} left to pay this month.`);
      }
    }
    if (!amount) throw new FormError("Enter the amount.");
    const id = randomUUID();
    const expenseId = randomUUID();
    return {
      payment: { id, staffId: member.id, date: p.date, type: p.type, mode: p.mode, amount, ...(p.note ? { note: p.note } : {}), expenseId, recordedBy: p.recordedBy, createdAt: now },
      expense: {
        id: expenseId,
        date: p.date,
        category: "Staff wages",
        section: "farm",
        description: `${p.type} — ${member.name}`,
        amount,
        addedBy: p.recordedBy,
        addedAt: now,
        salaryPaymentId: id,
      },
    };
  });
}

async function findMember(id: string): Promise<StaffMember> {
  const member = (await staff.listStaff()).find((s) => s.id === id);
  if (!member) throw new FormError("That staff member no longer exists.");
  return member;
}

function readStaff(fd: FormData): Pick<StaffMember, "name" | "job" | "salary"> {
  return {
    name: text(fd, "name", { required: true, max: 60 }),
    job: optionalText(fd, "job", 60),
    salary: num(fd, "salary", { required: true, min: 0, max: 1e7 })!,
  };
}

function monthOf(fd: FormData): string {
  const month = String(fd.get("month") ?? "");
  if (!MONTH.test(month)) throw new FormError("Pick a month.");
  return month;
}

function returnTo(fd: FormData): string {
  const back = String(fd.get("returnTo") ?? "");
  return back.startsWith("/salary") && !back.startsWith("//") ? back : "/salary";
}
