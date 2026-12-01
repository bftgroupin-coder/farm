import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { login } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, FarmMark } from "@/components/ui";
import { getCurrentUser, homeFor } from "@/lib/auth";

export const metadata: Metadata = { title: "Log in" };

const ROLES = [
  { value: "authority", label: "Authority" },
  { value: "staff", label: "Staff" },
] as const;

/**
 * The home page is the login screen. The form is static so it shows at once;
 * the session check streams in behind Suspense and sends someone who is
 * already signed in straight to their own screen.
 */
export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <Suspense fallback={null}>
        <SendHomeIfSignedIn />
      </Suspense>

      <div className="card flex w-full max-w-[880px] flex-wrap overflow-hidden">
        <section className="flex flex-[1_1_300px] flex-col justify-between gap-10 bg-forest p-8 sm:p-10">
          <div className="flex items-center gap-3">
            <FarmMark />
            <span className="font-display text-[17px] font-semibold text-white">Farm Management</span>
          </div>
          <div className="flex flex-col gap-3">
            <h1 className="text-3xl font-semibold text-white sm:text-[34px]">Welcome back</h1>
            <p className="max-w-xs text-[15px] leading-6 text-on-forest">
              Cows, goats, milk, expenses and the day&apos;s farm work, all in one place.
            </p>
          </div>
        </section>

        <section className="flex flex-[1_1_360px] flex-col gap-6 p-8 sm:p-10">
          <div className="flex flex-col gap-1.5">
            <h2 className="text-2xl font-semibold">Log in</h2>
            <p className="text-sm text-muted">Choose who you are, then enter your username and password.</p>
          </div>

          <ActionForm action={login} className="flex flex-col gap-5" aria-label="Log in">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="label pb-1.5">Log in as</legend>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-subtle p-1">
                {ROLES.map((r, i) => (
                  <label
                    key={r.value}
                    className="flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] text-[15px] font-semibold text-muted has-checked:bg-surface has-checked:text-ink has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-brand"
                  >
                    <input type="radio" name="role" value={r.value} defaultChecked={i === 0} className="sr-only" />
                    {r.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <Field label="Username" htmlFor="username">
              <input id="username" name="username" className="input" required autoComplete="username" autoCapitalize="none" spellCheck={false} />
            </Field>

            <Field label="Password" htmlFor="password">
              <input id="password" name="password" type="password" className="input" required autoComplete="current-password" />
            </Field>

            <SubmitButton className="btn-primary w-full" pendingText="Logging in…">
              Log in
            </SubmitButton>
          </ActionForm>
        </section>
      </div>
    </main>
  );
}

async function SendHomeIfSignedIn() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));
  return null;
}
