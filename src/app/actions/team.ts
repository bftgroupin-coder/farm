"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAuthority } from "@/lib/auth";
import { mutate } from "@/lib/db";
import { FormError, text } from "@/lib/form";
import { hashPassword } from "@/lib/password";
import type { ActionState } from "@/lib/types";
import { run } from "./run";

function password(fd: FormData) {
  const pw = String(fd.get("password") ?? "");
  if (pw.length < 6) throw new FormError("Password must be at least 6 characters.");
  return pw;
}

export async function addStaff(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const name = text(fd, "name", { required: true, max: 60 });
    const username = text(fd, "username", { required: true, max: 30 }).toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      throw new FormError("Username: 3–30 characters, letters, numbers, dot, dash or underscore.");
    }
    const role = "staff"; // one owner per farm: never a second authority
    const passwordHash = await hashPassword(password(fd));
    await mutate((db) => {
      if (db.users.some((u) => u.username === username)) throw new FormError(`Username "${username}" is taken.`);
      db.users.push({ id: randomUUID(), username, name, role, passwordHash, active: true, createdAt: new Date().toISOString() });
    });
    return `Account created for ${name}. They can sign in as "${username}".`;
  });
}

export async function setUserActive(fd: FormData) {
  const me = await requireAuthority();
  const id = String(fd.get("id") ?? "");
  const active = fd.get("active") === "true";
  if (id === me.id) return; // never lock yourself out
  await mutate((db) => {
    const u = db.users.find((x) => x.id === id);
    if (u) u.active = active;
  });
  revalidatePath("/", "layout");
}

export async function resetPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const id = text(fd, "id", { required: true });
    const passwordHash = await hashPassword(password(fd));
    const name = await mutate((db) => {
      const u = db.users.find((x) => x.id === id);
      if (!u) throw new FormError("That account no longer exists.");
      u.passwordHash = passwordHash;
      return u.name;
    });
    return `Password changed for ${name}.`;
  });
}

export async function updateFarmName(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const farmName = text(fd, "farmName", { required: true, max: 60 });
    await mutate((db) => {
      db.farmName = farmName;
    });
    return "Farm name updated.";
  });
}
