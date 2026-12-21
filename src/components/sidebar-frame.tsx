"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The owner's menu frame. On large screens it is a fixed side menu. On phones
 * and tablets it is a slim top bar (farm name + Menu button), and Menu slides
 * the same side menu in from the right (the Menu button's side) over the page, with the page dimmed
 * behind it.
 *
 * The drawer closes when the page changes, when a link or the dimmed page is
 * tapped, with its Close button, or on Escape. While it is open the page
 * behind does not scroll.
 */
export function SidebarFrame({ brand, actions, children }: { brand: ReactNode; /** Buttons in the phone top bar, such as the notification bell. */ actions?: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  // Remember which page the menu was opened on: navigating anywhere else closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) {
      // Back to the Menu button after closing, so keyboard users aren't lost.
      if (wasOpen.current) menuButton.current?.focus({ preventScroll: true });
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    closeButton.current?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenOn(null);
    };
    // Growing to the desktop layout shows the side menu anyway: drop the drawer state.
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onWide = () => desktop.matches && setOpenOn(null);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onWide);
    };
  }, [open]);

  return (
    <nav aria-label="Main" className="sticky top-0 z-40 lg:h-screen lg:w-60 lg:shrink-0">
      {/* Phones and tablets: the top bar. */}
      <div className="flex min-h-16 items-center justify-between gap-3 bg-forest px-4 shadow-[0_1px_0_rgb(0_0_0/0.08)] lg:hidden">
        {brand}
        <div className="flex items-center gap-1">
          {actions}
          <button
            ref={menuButton}
            type="button"
            aria-expanded={open}
            aria-controls="main-menu"
            onClick={() => setOpenOn(pathname)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-[15px] font-semibold text-on-forest hover:bg-forest-hover hover:text-white"
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            Menu
          </button>
        </div>
      </div>

      {/* The dimmed page behind the open drawer: tapping it closes the menu. */}
      <div
        aria-hidden="true"
        onClick={() => setOpenOn(null)}
        className={`fixed inset-0 bg-black/45 transition-opacity duration-200 motion-reduce:transition-none lg:hidden ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {/* The side menu: a drawer below lg, the fixed column from lg up. */}
      <div
        id="main-menu"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) setOpenOn(null);
        }}
        // Visible at once when opening (so Close can take focus); hidden only after the slide-out when closing.
        className={`fixed inset-y-0 right-0 flex w-80 max-w-[85vw] flex-col gap-6 overflow-y-auto bg-forest px-4 pt-3 pb-4 shadow-2xl duration-200 ease-out motion-reduce:transition-none ${
          open ? "visible translate-x-0 transition-[translate]" : "invisible translate-x-full transition-[translate,visibility]"
        } lg:visible lg:static lg:h-full lg:w-full lg:max-w-none lg:translate-x-0 lg:gap-7 lg:px-4 lg:py-6 lg:shadow-none lg:transition-none`}
      >
        <div className="flex min-h-13 items-center justify-between gap-3 border-b border-forest-line pb-3 lg:min-h-0 lg:border-0 lg:px-2 lg:pb-0">
          {brand}
          <button
            ref={closeButton}
            type="button"
            aria-expanded={open}
            aria-controls="main-menu"
            onClick={() => setOpenOn(null)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-[15px] font-semibold text-on-forest hover:bg-forest-hover hover:text-white lg:hidden"
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
            Close
          </button>
        </div>
        {children}
      </div>
    </nav>
  );
}
