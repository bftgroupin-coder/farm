import type { ReactNode } from "react";
import { FarmMark } from "@/components/ui";

/** The two-panel card used by the Log in and Create account screens. */
export function AuthShell({ heading, blurb, children }: { heading: string; blurb: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="card flex w-full max-w-[880px] flex-wrap overflow-hidden">
        <section className="flex flex-[1_1_300px] flex-col justify-between gap-10 bg-forest p-8 sm:p-10">
          <div className="flex items-center gap-3">
            <FarmMark />
            <span className="font-display text-[17px] font-semibold text-white">Farm Management</span>
          </div>
          <div className="flex flex-col gap-3">
            <h1 className="text-3xl font-semibold text-white sm:text-[34px]">{heading}</h1>
            <p className="max-w-xs text-[15px] leading-6 text-on-forest">{blurb}</p>
          </div>
        </section>

        <section className="flex flex-[1_1_360px] flex-col gap-6 p-8 sm:p-10">{children}</section>
      </div>
    </main>
  );
}
