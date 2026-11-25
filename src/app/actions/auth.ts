"use server";

import { redirect } from "next/navigation";
import { homeFor } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { endSession, startSession } from "@/lib/session";
import type { ActionState } from "@/lib/types";

export async function login(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const role = fd.get("role") === "staff" ? "staff" : "authority";

  if (!username || !password) return { error: "Enter your username and password." };

  const db = await readDb();
  const user = db.users.find((u) => u.username === username);
  const valid = user ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !valid) return { error: "Wrong username or password." };
  if (!user.active) return { error: "This account has been switched off. Ask the farm authority." };
  if (user.role !== role) {
    return { error: user.role === "staff" ? "This is a staff account — choose Staff above." : "This is an authority account — choose Authority above." };
  }

  await startSession(user.id);
  redirect(homeFor(user.role));
}

export async function logout() {
  await endSession();
  redirect("/login");
}
