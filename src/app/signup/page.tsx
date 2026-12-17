import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signup } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { PasswordInput } from "@/components/password-input";
import { Field } from "@/components/ui";
import { getCurrentUser, homeFor, ownerExists } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create the owner account for your farm and start tracking cows, goats, milk and expenses.",
  alternates: { canonical: "/signup" },
};

/**
 * One owner per farm: this screen works only while the farm has no owner.
 * Once the owner exists, anyone who opens it is sent to Log in.
 */
export default function SignupPage() {
  return (
    <AuthShell heading="Set up your farm" blurb="One owner account runs the whole farm: herd, milk, expenses and staff pay.">
      <Suspense fallback={null}>
        <SendAwayIfClosed />
      </Suspense>

      <div className="flex flex-col gap-1.5">
        <h2 className="text-2xl font-semibold">Create account</h2>
        <p className="text-sm text-muted">This is the only account for the farm. Keep the password safe.</p>
      </div>

      <ActionForm action={signup} className="flex flex-col gap-5" aria-label="Create account">
        <Field label="Your name" htmlFor="name">
          <input id="name" name="name" className="input" required maxLength={60} autoComplete="name" />
        </Field>

        <Field label="Username" htmlFor="username">
          <input id="username" name="username" className="input" required maxLength={60} autoComplete="username" autoCapitalize="none" spellCheck={false} />
        </Field>

        <Field label="Email (for password reset)" htmlFor="email">
          <input id="email" name="email" type="email" className="input" required maxLength={120} autoComplete="email" autoCapitalize="none" spellCheck={false} />
        </Field>

        <Field label="Password" htmlFor="password">
          <PasswordInput id="password" name="password" required minLength={8} autoComplete="new-password" />
        </Field>

        <Field label="Confirm password" htmlFor="confirm">
          <PasswordInput id="confirm" name="confirm" required minLength={8} autoComplete="new-password" />
        </Field>

        <SubmitButton className="btn-primary w-full" pendingText="Creating account…">
          Create account
        </SubmitButton>
      </ActionForm>

      <p className="text-center text-sm text-muted">
        Already set up?{" "}
        <Link href="/" className="font-semibold text-brand underline-offset-2 hover:underline">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}

async function SendAwayIfClosed() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));
  if (await ownerExists()) redirect("/");
  return null;
}
