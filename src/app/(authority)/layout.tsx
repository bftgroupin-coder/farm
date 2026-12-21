import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { QueryProvider } from "@/components/query-provider";
import { Sidebar } from "@/components/sidebar";
import { VaccineReminders } from "@/components/vaccine-reminders";

/** Owner-only screens behind login: never indexed. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Shell for the owner's screens: side menu, vaccination reminders, page. Each page checks access itself. */
export default function AuthorityLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar />
      <div className="min-w-0 flex-1">
        {/* Streams in after the page: it never holds the page up. */}
        <Suspense fallback={null}>
          <VaccineReminders />
        </Suspense>
        <QueryProvider>{children}</QueryProvider>
      </div>
    </div>
  );
}
