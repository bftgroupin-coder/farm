import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { initials } from "@/lib/format";
import { NavLinks } from "./nav-links";
import { FarmMark } from "./ui";

/**
 * The owner's side menu. The links are static; the farm name and the signed-in
 * user read the request, so they stream in behind their own Suspense boundary
 * and never hold up the page.
 */
export function Sidebar() {
  return (
    <nav aria-label="Main" className="flex flex-[1_1_240px] flex-col gap-7 bg-forest px-4 py-6">
      <div className="flex items-center gap-3 px-2">
        <FarmMark />
        <div className="flex flex-col">
          <Suspense fallback={<span className="font-display text-[17px] font-semibold text-white">Farm</span>}>
            <FarmName />
          </Suspense>
          <span className="text-xs text-on-forest-muted">Farm Management</span>
        </div>
      </div>
      <NavLinks />
      <Suspense fallback={<div className="mt-auto h-[61px]" />}>
        <UserCard />
      </Suspense>
    </nav>
  );
}

async function FarmName() {
  const { farmName } = await readDb();
  return <span className="font-display text-[17px] font-semibold text-white">{farmName}</span>;
}

async function UserCard() {
  const user = await getCurrentUser();
  if (!user) return null;
  return (
    <div className="mt-auto flex items-center gap-3 border-t border-forest-line p-3">
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-forest-line text-sm font-semibold text-white">
        {initials(user.name)}
      </span>
      <div className="flex flex-1 flex-col">
        <span className="text-sm font-semibold text-white">{user.name}</span>
        <span className="text-xs text-on-forest-muted">{user.role === "authority" ? "Authority" : "Staff"}</span>
      </div>
      <form action={logout}>
        <button type="submit" className="min-h-11 cursor-pointer px-1 text-[13px] text-on-forest underline hover:text-white">
          Log out
        </button>
      </form>
    </div>
  );
}
