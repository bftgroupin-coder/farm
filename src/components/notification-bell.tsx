"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { VaccineReminder } from "@/lib/data/vaccine-reminders";

/**
 * The bell in the menu bar. Its red count is the vaccinations due today or
 * overdue (a dose counts from its due date, not before). Opening it lists
 * every dated dose still to give: overdue, due today, then coming up.
 */
export function NotificationBell({
  reminders,
  variant = "icon",
}: {
  reminders: VaccineReminder[];
  /** icon: the bell alone (phone top bar). row: a full-width "Notifications" menu row (desktop side menu). */
  variant?: "icon" | "row";
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const overdue = reminders.filter((r) => r.days < 0);
  const today = reminders.filter((r) => r.days === 0);
  const upcoming = reminders.filter((r) => r.days > 0);
  const count = overdue.length + today.length;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const label = count ? `Notifications: ${count} vaccination${count === 1 ? "" : "s"} due` : "Notifications";

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={
          variant === "row"
            ? `flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-[15px] font-medium hover:bg-forest-hover hover:text-white ${open ? "bg-forest-hover text-white" : "text-on-forest"}`
            : "relative inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-on-forest hover:bg-forest-hover hover:text-white"
        }
      >
        <svg aria-hidden="true" width={variant === "row" ? 19 : 22} height={variant === "row" ? 19 : 22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {variant === "row" ? <span className="flex-1 text-left">Notifications</span> : null}
        {count ? (
          <span
            aria-hidden="true"
            className={`${variant === "row" ? "" : "absolute top-1 right-1"} flex min-w-5 items-center justify-center rounded-full bg-[#d93a26] px-1 text-[11px] leading-5 font-bold text-white`}
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </button>

      {/* On the page itself: the side menu would clip it. Only opened by a click, so document exists. */}
      {open
        ? createPortal(
            <div
              ref={panel}
              id={panelId}
              role="region"
              aria-label="Notifications"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("a")) setOpen(false);
              }}
              // Phones: under the top bar, full width. Large screens: beside the side menu.
              className={`fixed inset-x-2 top-16 z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl lg:inset-x-auto lg:left-[248px] lg:w-[380px] ${variant === "row" ? "lg:top-auto lg:bottom-4" : "lg:top-4"}`}
            >
              <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
                <h2 className="text-base font-semibold">Notifications</h2>
                <button type="button" onClick={() => setOpen(false)} className="min-h-9 cursor-pointer rounded-lg px-2 text-sm text-muted hover:text-ink">
                  Close
                </button>
              </div>
              <div className="flex flex-col gap-4 overflow-y-auto px-4 py-3">
                {reminders.length ? (
                  <>
                    <Group title="Overdue" items={overdue} tone="bad" />
                    <Group title="Due today" items={today} tone="bad" />
                    <Group title="Coming up" items={upcoming} tone="muted" />
                  </>
                ) : (
                  <p className="py-4 text-sm text-muted">No vaccinations planned. A “Next dose due” date you enter shows here, and alerts you on that day.</p>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line-soft px-4 py-3 text-sm">
                <Link href="/goats/vaccination">Goat vaccination schedule</Link>
                <Link href="/cows">Cows</Link>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function Group({ title, items, tone }: { title: string; items: VaccineReminder[]; tone: "bad" | "muted" }) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className={`text-xs font-semibold tracking-wide uppercase ${tone === "bad" ? "text-bad-fg" : "text-muted"}`}>
        {title} · {items.length}
      </h3>
      <ul className="flex flex-col">
        {items.map((r) => (
          <li key={r.key}>
            <Link href={r.href} className="flex items-baseline justify-between gap-3 rounded-lg px-2 py-2 text-sm text-ink no-underline hover:bg-subtle hover:text-ink">
              <span className="font-semibold">{r.label}</span>
              <span className={`shrink-0 whitespace-nowrap text-[13px] ${tone === "bad" ? "font-semibold text-bad-fg" : "text-muted"}`}>{when(r)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function when(r: VaccineReminder) {
  if (r.days < 0) return `${-r.days} day${r.days === -1 ? "" : "s"} late`;
  if (r.days === 0) return "Today";
  if (r.days === 1) return "Tomorrow";
  const d = new Date(`${r.due}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  return r.days <= 7 ? `${d} · in ${r.days} days` : d;
}
