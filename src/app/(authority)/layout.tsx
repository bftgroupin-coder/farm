import type { Metadata } from "next";
import type { ReactNode } from "react";
import { QueryProvider } from "@/components/query-provider";
import { Sidebar } from "@/components/sidebar";

/** Owner-only screens behind login: never indexed. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Shell for the owner's screens: side menu + page. Each page checks access itself. */
export default function AuthorityLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <QueryProvider>{children}</QueryProvider>
      </div>
    </div>
  );
}
