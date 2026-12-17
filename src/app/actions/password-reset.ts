"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { mutate, readDb } from "@/lib/db";
import { FormError } from "@/lib/form";
import { sendMail } from "@/lib/mail";
import { hashPassword } from "@/lib/password";
import { hashResetToken, newResetToken, RESET_LINK_MINUTES, RESET_RESEND_SECONDS, userForResetToken } from "@/lib/password-reset";
import { SITE_URL } from "@/lib/site";
import type { ActionState } from "@/lib/types";

/** Shown whatever happens, so the page never tells anyone which emails have an account. */
const SENT =
  "If that email belongs to the farm owner, a reset link is on its way. Check your inbox (and spam). The link works for 60 minutes.";

/** Forgot password: email the owner a one-time link to set a new password. */
export async function requestPasswordReset(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    return await startPasswordReset(fd);
  } catch (err) {
    // Usually the database being unreachable (no internet, DNS trouble).
    console.error("[reset] Could not start a password reset:", err);
    return { error: "Couldn't reach the farm database just now. Check your internet connection and try again." };
  }
}

async function startPasswordReset(fd: FormData): Promise<ActionState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter the email address you log in with." };

  // The owner's saved email; owners who signed up before there was an email
  // field are matched by a username that is itself an email.
  const user = (await readDb()).users.find(
    (u) => (u.email ?? u.username) === email && u.role === "authority" && u.active,
  );
  const recent = user?.resetRequestedAt && Date.now() - Date.parse(user.resetRequestedAt) < RESET_RESEND_SECONDS * 1000;
  if (!user || recent) return { ok: true, message: SENT };

  const token = newResetToken();
  const now = new Date();
  await mutate((db) => {
    const u = db.users.find((x) => x.id === user.id);
    if (!u) return;
    u.resetTokenHash = hashResetToken(token);
    u.resetExpires = new Date(now.getTime() + RESET_LINK_MINUTES * 60_000).toISOString();
    u.resetRequestedAt = now.toISOString();
  });

  // Sent after the reply goes out, so the button doesn't wait on Resend and
  // answers as fast for the owner's email as for any other.
  after(async () => {
    try {
      await sendMail({
        to: email,
        subject: "Reset your Farm Management password",
        text: [
          `Hi ${user.name},`,
          "",
          "Someone asked to reset the password for your Farm Management account. To choose a new password, open this link:",
          "",
          `${SITE_URL}/reset-password?token=${token}`,
          "",
          `The link works for ${RESET_LINK_MINUTES} minutes and only once. If you didn't ask for this, ignore this email: your password stays the same.`,
        ].join("\n"),
      });
    } catch (err) {
      console.error("[mail] Could not send the reset email:", err);
    }
  });
  return { ok: true, message: SENT };
}

/** The page the emailed link opens: set the new password and use up the link. */
export async function resetPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const token = String(fd.get("token") ?? "");
    const password = String(fd.get("password") ?? "");
    if (password.length < 8) throw new FormError("Password must be at least 8 characters.");
    if (password !== String(fd.get("confirm") ?? "")) throw new FormError("The two passwords don't match.");

    const user = await userForResetToken(token);
    if (!user) throw new FormError("This reset link has expired or was already used. Ask for a new one.");

    const passwordHash = await hashPassword(password);
    await mutate((db) => {
      const u = db.users.find((x) => x.id === user.id);
      // Checked again inside the write so one link can't be used twice at once.
      if (!u || u.resetTokenHash !== user.resetTokenHash) throw new FormError("This reset link was already used. Ask for a new one.");
      u.passwordHash = passwordHash;
      delete u.resetTokenHash;
      delete u.resetExpires;
    });
  } catch (err) {
    if (err instanceof FormError) return { error: err.message };
    throw err;
  }
  // Straight on to Log in, which says the password was changed.
  redirect("/?reset=done");
}
