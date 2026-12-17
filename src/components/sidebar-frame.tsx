"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

/**
 * The owner's menu frame. On large screens it is a fixed side menu. On phones
 * and tablets it is a slim top bar (farm name + Menu button) and the links fold
 * out below it, so the page itself starts on the first screen.
 *
 * The menu closes when the page changes, when a link is tapped, or on Escape.
 */
export function SidebarFrame({ brand, children }: { brand: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  // Remember which page the menu was opened on: navigating anywhere else closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenOn(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <nav
      aria-label="Main"
      className="sticky top-0 z-40 flex flex-col bg-forest shadow-[0_1px_0_rgb(0_0_0/0.08)] lg:h-screen lg:w-60 lg:shrink-0 lg:gap-7 lg:overflow-y-auto lg:px-4 lg:py-6 lg:shadow-none"
    >
      <div className="flex min-h-16 items-center justify-between gap-3 px-4 lg:min-h-0 lg:px-2">
        {brand}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="main-menu"
          onClick={() => setOpenOn(open ? null : pathname)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-[15px] font-semibold text-on-forest hover:bg-forest-hover hover:text-white lg:hidden"
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? (
              <path d="M6 6l12 12M18 6L6 18" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <div
        id="main-menu"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) setOpenOn(null);
        }}
        className={`${open ? "flex" : "hidden"} max-h-[calc(100dvh-4rem)] flex-col gap-6 overflow-y-auto border-t border-forest-line px-4 pt-3 pb-4 lg:flex lg:max-h-none lg:flex-1 lg:gap-7 lg:overflow-visible lg:border-0 lg:p-0`}
      >
        {children}
      </div>
    </nav>
  );
}
