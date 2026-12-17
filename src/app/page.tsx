import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { login } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AuthShell } from "@/components/auth-shell";
import { PasswordInput } from "@/components/password-input";
import { Field } from "@/components/ui";
import { getCurrentUser, homeFor, ownerExists } from "@/lib/auth";

export const metadata: Metadata = {
  // The root layout's title template only applies to child pages, not this one.
  title: { absolute: "Log in · Farm Management" },
  description: "Log in to Farm Management to run your cows, goats, milk, expenses and staff salaries from one place.",
  alternates: { canonical: "/" },
};

/**
 * The home page is the login screen. Only the farm owner has an account.
 * The form is static so it shows at once; the session check and the
 * "Create account" link (shown only while the farm has no owner yet) stream
 * in behind Suspense.
 */
export default function LoginPage({ searchParams }: PageProps<"/">) {
  return (
    <AuthShell heading="Welcome back" blurb="Cows, goats, milk, expenses and the day's farm work, all in one place.">
      <Suspense fallback={null}>
        <SendHomeIfSignedIn />
      </Suspense>

      <div className="flex flex-col gap-1.5">
        <h2 className="text-2xl font-semibold">Log in</h2>
        <p className="text-sm text-muted">Enter the farm owner&apos;s username or email, and password.</p>
      </div>

      <Suspense fallback={null}>
        <ResetNotice searchParams={searchParams} />
      </Suspense>

      <ActionForm action={login} className="flex flex-col gap-5" aria-label="Log in">
        <Field label="Username or email" htmlFor="username">
          <input id="username" name="username" className="input" required autoComplete="username" autoCapitalize="none" spellCheck={false} />
        </Field>

        <Field label="Password" htmlFor="password">
          <PasswordInput id="password" name="password" required autoComplete="current-password" />
          <Link href="/forgot-password" className="self-end text-sm font-semibold text-brand underline-offset-2 hover:underline">
            Forgot password?
          </Link>
        </Field>

        <SubmitButton className="btn-primary w-full" pendingText="Logging in…">
          Log in
        </SubmitButton>
      </ActionForm>

      <Suspense fallback={null}>
        <CreateAccountLink />
      </Suspense>
    </AuthShell>
  );
}

async function SendHomeIfSignedIn() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));
  return null;
}

/** Shown after Choose a new password sends the owner here. */
async function ResetNotice({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { reset } = await searchParams;
  if (reset !== "done") return null;
  return (
    <p role="status" className="rounded-lg bg-ok-bg px-3 py-2 text-sm text-ok-fg">
      Your password has been changed. Log in with your new password.
    </p>
  );
}

async function CreateAccountLink() {
  if (await ownerExists()) return null;
  return (
    <p className="text-center text-sm text-muted">
      Setting up for the first time?{" "}
      <Link href="/signup" className="font-semibold text-brand underline-offset-2 hover:underline">
        Create account
      </Link>
    </p>
  );
}
