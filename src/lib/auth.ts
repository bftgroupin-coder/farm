import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { readDb } from "./db";
import { getSessionUserId } from "./session";
import type { Role, SessionUser } from "./types";

/** The signed-in user, or null. Deduplicated per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const uid = await getSessionUserId();
  if (!uid) return null;
  const db = await readDb();
  const u = db.users.find((x) => x.id === uid && x.active);
  return u ? { id: u.id, name: u.name, username: u.username, role: u.role } : null;
});

/** True once the farm's single owner account exists (sign-up is then closed). */
export async function ownerExists(): Promise<boolean> {
  const db = await readDb();
  return db.users.some((u) => u.role === "authority");
}

export function homeFor(role: Role) {
  return role === "authority" ? "/dashboard" : "/staff";
}

/** Any signed-in user. Redirects to login otherwise. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  return user;
}

/** Authority only. Staff are sent to their own page. */
export async function requireAuthority(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "authority") redirect("/staff");
  return user;
}
