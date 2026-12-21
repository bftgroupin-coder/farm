"use client";

import type { AnchorHTMLAttributes, MouseEvent } from "react";

/**
 * Change the URL without asking the server for the page again. Next.js picks
 * up pushState, so useSearchParams() re-renders with the new params, and the
 * screen draws from TanStack Query's cache. Back/forward work as usual.
 */
export function pushUrl(href: string) {
  window.history.pushState(null, "", href);
}

/** True when the click should open a new tab/window instead (Ctrl/⌘/Shift/middle click). */
export function wantsNewTab(e: MouseEvent) {
  return e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;
}

/** A plain link that moves within the current screen via pushUrl. It still works as a link without JavaScript. */
export function ShallowLink({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || wantsNewTab(e)) return;
        e.preventDefault();
        pushUrl(href);
      }}
      {...rest}
    />
  );
}
