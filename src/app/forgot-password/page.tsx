import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordReset } from "@/app/actions/password-reset";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { Field } from "@/components/ui";

export const metadata: Metadata = {
  title: "Forgot password",
  description: "Get a link by email to set a new password for your farm account.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <AuthShell heading="Forgot your password?" blurb="It happens. We'll email you a link to choose a new one.">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-2xl font-semibold">Reset password</h2>
        <p className="text-sm text-muted">Enter the email address you log in with.</p>
      </div>

      <ActionForm action={requestPasswordReset} className="flex flex-col gap-5" aria-label="Reset password">
        <Field label="Email" htmlFor="email">
          <input id="email" name="email" type="email" className="input" required autoComplete="email" autoCapitalize="none" spellCheck={false} />
        </Field>

        <SubmitButton className="btn-primary w-full" pendingText="Sending…">
          Send reset link
        </SubmitButton>
      </ActionForm>

      <p className="text-center text-sm text-muted">
        Remembered it?{" "}
        <Link href="/" className="font-semibold text-brand underline-offset-2 hover:underline">
          Back to Log in
        </Link>
      </p>
    </AuthShell>
  );
}
