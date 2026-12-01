import type { ReactNode } from "react";
import { Sidebar } from "@/components/sidebar";

/** Shell for the owner's screens: side menu + page. Each page checks access itself. */
export default function AuthorityLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-wrap">
      <Sidebar />
      <div className="min-w-0 flex-[999_1_560px]">{children}</div>
    </div>
  );
}
