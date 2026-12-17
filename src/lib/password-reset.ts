import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { readDb } from "./db";
import type { User } from "./types";

/** How long an emailed reset link works. */
export const RESET_LINK_MINUTES = 60;
/** Minimum gap between two reset emails for the same account. */
export const RESET_RESEND_SECONDS = 60;

/** A new random token for the link; only its hash is stored. */
export function newResetToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The owner a reset link belongs to, or null if the link is wrong, used or expired. */
export async function userForResetToken(token: string): Promise<User | null> {
  if (!token) return null;
  const hash = hashResetToken(token);
  const db = await readDb();
  const user = db.users.find((u) => u.resetTokenHash === hash && u.active && u.role === "authority");
  if (!user?.resetExpires || Date.parse(user.resetExpires) < Date.now()) return null;
  return user;
}
