"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { VaccineReminder } from "@/lib/data/vaccine-reminders";

const STORE_KEY = "farm:vaccine-reminders-hidden";
const SHOWN = 3;

/**
 * The vaccination reminder: a card that pops up in the bottom corner, like a
 * site notification, for doses due today or overdue. OK puts it away for the
 * rest of the day; a dose that newly comes due brings it back.
 */
export function ReminderBar({ today, reminders }: { today: string; reminders: VaccineReminder[] }) {
  const signature = `${today}|${reminders.map((r) => r.key).join(",")}`;
  // Hidden until the browser has checked whether OK was already clicked today,
  // so a dismissed card never flashes up on load.
  const [visible, setVisible] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(STORE_KEY) === signature;
    } catch {
      // Storage blocked (private window): show it each time.
    }
    // Reading browser storage after the first paint: the server can't know it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(!seen);
  }, [signature]);

  if (!visible) return null;

  const overdue = reminders.filter((r) => r.days < 0).length;
  const dueToday = reminders.length - overdue;
  const headline = [
    dueToday ? `${dueToday} vaccination${dueToday === 1 ? " is" : "s are"} due today` : "",
    overdue ? `${overdue} ${dueToday ? "" : `vaccination${overdue === 1 ? " is" : "s are"} `}overdue` : "",
  ]
    .filter(Boolean)
    .join(", ");

  function ok() {
    try {
      localStorage.setItem(STORE_KEY, signature);
    } catch {
      // Not remembered, but gone for now.
    }
    setVisible(false);
  }

  return (
    <section
      aria-label="Vaccination reminders"
      // Phones: across the bottom. Larger screens: the bottom-right corner.
      className="fixed inset-x-3 bottom-3 z-50 flex max-h-[70vh] flex-col overflow-hidden rounded-2xl border border-line border-l-[6px] border-l-bad-fg bg-surface text-ink shadow-[0_12px_40px_rgb(0_0_0/0.22)] motion-safe:animate-[toast-in_220ms_ease-out] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[400px]"
    >
      <div className="flex items-start gap-3 overflow-y-auto px-4 pt-4 pb-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bad-bg text-bad-fg">
          <BellIcon />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-[15px] font-semibold">{headline}</p>
          <ul className="flex flex-col gap-1 text-sm">
            {(showAll ? reminders : reminders.slice(0, SHOWN)).map((r) => (
              <li key={r.key} className="flex flex-wrap items-baseline gap-x-2">
                <Link href={r.href} onClick={ok} className="font-semibold">
                  {r.label}
                </Link>
                <span className={r.days < 0 ? "font-semibold text-bad-fg" : "text-muted"}>{when(r.days)}</span>
              </li>
            ))}
          </ul>
          {reminders.length > SHOWN ? (
            <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className="cursor-pointer self-start text-sm font-semibold text-brand underline">
              {showAll ? "Show fewer" : `Show all ${reminders.length}`}
            </button>
          ) : null}
        </div>
      </div>
      <div className="flex justify-end border-t border-line-soft bg-subtle px-4 py-2.5">
        <button type="button" onClick={ok} className="btn-primary min-h-10 px-6">
          OK
        </button>
      </div>
    </section>
  );
}

function when(days: number) {
  if (days < 0) return `overdue by ${-days} day${days === -1 ? "" : "s"}`;
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  return `due in ${days} days`;
}

function BellIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
