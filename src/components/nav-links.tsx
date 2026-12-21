"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/cows", label: "Cows" },
  { href: "/goats", label: "Goats" },
  { href: "/goats/vaccination", label: "Goat Vaccination" },
  { href: "/milk", label: "Milk Production" },
  { href: "/expenses", label: "Expenses" },
  { href: "/profit", label: "Profit & Loss" },
  { href: "/salary", label: "Staff Salary" },
] as const;

export function NavLinks() {
  const pathname = usePathname();
  // The longest link that matches wins, so /goats/vaccination doesn't also light up Goats.
  const active = LINKS.filter((l) => pathname === l.href || pathname.startsWith(`${l.href}/`)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0]?.href;

  return <NavLinkList active={active} />;
}

/** The menu links, with `active` marked as the current page (none when left out). */
export function NavLinkList({ active }: { active?: string }) {
  return (
    <div className="flex flex-col gap-1">
      {LINKS.map((l) => {
        const isActive = l.href === active;
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex min-h-11 items-center rounded-lg px-3 text-[15px] font-medium no-underline ${
              isActive ? "bg-leaf text-[#14281a] hover:text-[#14281a]" : "text-on-forest hover:bg-forest-hover hover:text-white"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </div>
  );
}
