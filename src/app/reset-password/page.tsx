import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { resetPassword } from "@/app/actions/password-reset";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { PasswordInput } from "@/components/password-input";
import { Field } from "@/components/ui";
import { userForResetToken } from "@/lib/password-reset";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false, follow: false },
  // The link carries a secret token: never pass it on to other sites.
  referrer: "no-referrer",
};

/** Opened from the link in the Forgot password email. */
export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <AuthShell heading="Choose a new password" blurb="Pick a password you haven't used here before, at least 8 characters long.">
      <Suspense fallback={null}>
        <ResetForm searchParams={searchParams} />
      </Suspense>

      <p className="text-center text-sm text-muted">
        <Link href="/" className="font-semibold text-brand underline-offset-2 hover:underline">
          Back to Log in
        </Link>
      </p>
    </AuthShell>
  );
}

async function ResetForm({ searchParams }: { searchParams: PageProps<"/reset-password">["searchParams"] }) {
  const { token: raw } = await searchParams;
  const token = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  const user = await userForResetToken(token);

  if (!user) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold">Link not valid</h2>
        <p className="text-sm text-muted">This reset link has expired or was already used. Links work for 60 minutes, once.</p>
        <Link href="/forgot-password" className="btn-primary w-full text-center">
          Get a new link
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-2xl font-semibold">New password</h2>
        <p className="text-sm text-muted">For {user.username}</p>
      </div>

      <ActionForm action={resetPassword} className="flex flex-col gap-5" aria-label="Choose a new password">
        <input type="hidden" name="token" value={token} />
        <Field label="New password" htmlFor="password">
          <PasswordInput id="password" name="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm">
          <PasswordInput id="confirm" name="confirm" required minLength={8} autoComplete="new-password" />
        </Field>
        <SubmitButton className="btn-primary w-full" pendingText="Saving…">
          Save new password
        </SubmitButton>
      </ActionForm>
    </>
  );
}
