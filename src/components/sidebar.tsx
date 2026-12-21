import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { initials } from "@/lib/format";
import { NavLinkList, NavLinks } from "./nav-links";
import { SidebarFrame } from "./sidebar-frame";
import { FarmMark } from "./ui";

/**
 * The owner's side menu. The links are static; the farm name and the signed-in
 * user read the request, so they stream in behind their own Suspense boundary
 * and never hold up the page.
 *
 * The frame and links read the URL (usePathname). On pages whose address holds
 * an id (/cows/<id>) that is only known per request, so the menu streams in
 * behind a look-alike with the same links and no current page marked.
 */
export function Sidebar() {
  const brand = (
    <div className="flex min-w-0 items-center gap-3">
      <FarmMark />
      <div className="flex min-w-0 flex-col">
        <Suspense fallback={<span className="font-display text-[17px] font-semibold text-white">Farm</span>}>
          <FarmName />
        </Suspense>
        <span className="text-xs text-on-forest-muted">Farm Management</span>
      </div>
    </div>
  );
  return (
    <Suspense fallback={<SidebarStandIn brand={brand} />}>
      <SidebarFrame brand={brand}>
        <NavLinks />
        <Suspense fallback={<div className="mt-auto h-[61px]" />}>
          <UserCard />
        </Suspense>
      </SidebarFrame>
    </Suspense>
  );
}

/** Same size and look as SidebarFrame, without the Menu drawer or a current page. */
function SidebarStandIn({ brand }: { brand: React.ReactNode }) {
  return (
    <nav aria-label="Main" className="sticky top-0 z-40 lg:h-screen lg:w-60 lg:shrink-0">
      <div className="flex min-h-16 items-center bg-forest px-4 shadow-[0_1px_0_rgb(0_0_0/0.08)] lg:hidden">{brand}</div>
      <div className="hidden h-full flex-col gap-7 bg-forest px-4 py-6 lg:flex">
        <div className="px-2">{brand}</div>
        <NavLinkList />
      </div>
    </nav>
  );
}

async function FarmName() {
  const { farmName } = await readDb();
  return <span className="truncate font-display text-[17px] font-semibold text-white">{farmName}</span>;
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
