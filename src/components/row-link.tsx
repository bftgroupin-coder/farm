"use client";

import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import { pushUrl } from "./shallow-link";

/** Clicks on these inside a row do their own thing, not open the row. */
const OWN_CLICK = "a, button, input, select, textarea, label, summary, details, form";

/**
 * A table row that opens `href` when clicked anywhere. Buttons, links and
 * inputs inside it keep working as before. Keyboard and screen reader users
 * use the row's own View / Edit link, so this adds no extra tab stop.
 */
export function ClickableRow({
  href,
  selected = false,
  scroll = false,
  shallow = false,
  className = "",
  children,
}: {
  href: string;
  selected?: boolean;
  /** Scroll to the top after opening: true when the row opens a page of its own. */
  scroll?: boolean;
  /** Stay on this screen and only change the URL (the screen draws from its query cache). */
  shallow?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();

  function open(e: MouseEvent<HTMLTableRowElement>) {
    if (e.defaultPrevented || e.button !== 0) return;
    if ((e.target as HTMLElement).closest(OWN_CLICK)) return;
    // Selecting text to copy it shouldn't open the row.
    if (window.getSelection()?.toString()) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      window.open(href, "_blank", "noopener");
      return;
    }
    if (shallow) pushUrl(href);
    else router.push(href, { scroll });
  }

  /** Warm the next screen while the pointer is on the row. */
  function warm() {
    if (!shallow) router.prefetch(href);
  }

  return (
    <tr
      onClick={open}
      onPointerEnter={warm}
      aria-current={selected ? "true" : undefined}
      className={`cursor-pointer transition-colors ${selected ? "" : "hover:bg-subtle"} ${className}`}
    >
      {children}
    </tr>
  );
}
