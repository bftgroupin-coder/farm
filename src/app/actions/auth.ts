"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { homeFor } from "@/lib/auth";
import { mutate, readDb } from "@/lib/db";
import { FormError, text } from "@/lib/form";
import { hashPassword, verifyPassword } from "@/lib/password";
import { endSession, startSession } from "@/lib/session";
import type { ActionState } from "@/lib/types";

export async function login(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");

  if (!username || !password) return { error: "Enter your username and password." };

  const db = await readDb();
  // The username or the saved email both work, since Forgot password asks for the email.
  const user = db.users.find((u) => u.username === username || (u.email && u.email === username));
  const valid = user ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !valid) return { error: "Wrong username or password." };
  if (!user.active) return { error: "This account has been switched off." };
  // One owner per farm: only the authority account can sign in.
  if (user.role !== "authority") return { error: "Only the farm owner can log in." };

  await startSession(user.id);
  redirect(homeFor(user.role));
}

/** Creates the farm's single owner account. Refused once an owner exists. */
export async function signup(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let userId: string;
  try {
    const name = text(fd, "name", { required: true, max: 60 });
    const username = text(fd, "username", { required: true, max: 60 }).toLowerCase();
    if (!/^[a-z0-9._@+-]{3,60}$/.test(username)) {
      throw new FormError("Username: 3–60 characters, letters, numbers or . _ @ + -");
    }
    const email = text(fd, "email", { required: true, max: 120 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new FormError("Enter a valid email address.");
    const password = String(fd.get("password") ?? "");
    if (password.length < 8) throw new FormError("Password must be at least 8 characters.");
    if (password !== String(fd.get("confirm") ?? "")) throw new FormError("The two passwords don't match.");

    const passwordHash = await hashPassword(password);
    userId = await mutate((db) => {
      // Checked inside the write so two people signing up at once can't both win.
      if (db.users.some((u) => u.role === "authority")) {
        throw new FormError("This farm already has an owner. Log in instead.");
      }
      if (db.users.some((u) => u.username === username)) throw new FormError(`Username "${username}" is taken.`);
      const id = randomUUID();
      db.users.push({ id, username, name, email, role: "authority", passwordHash, active: true, createdAt: new Date().toISOString() });
      return id;
    });
  } catch (err) {
    if (err instanceof FormError) return { error: err.message };
    throw err;
  }

  await startSession(userId);
  redirect(homeFor("authority"));
}

export async function logout() {
  await endSession();
  redirect("/");
}
