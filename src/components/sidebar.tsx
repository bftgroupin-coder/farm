import { connection } from "next/server";
import { cache, Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { vaccineReminders } from "@/lib/data/vaccine-reminders";
import { todayISO } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { initials } from "@/lib/format";
import { NavLinkList, NavLinks } from "./nav-links";
import { NotificationBell } from "./notification-bell";
import { SidebarFrame } from "./sidebar-frame";
import { FarmMark } from "./ui";
import { UserMenu } from "./user-menu";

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
      <SidebarFrame
        brand={brand}
        actions={
          <Suspense fallback={<NotificationBell reminders={[]} />}>
            <Notifications />
          </Suspense>
        }
      >
        <NavLinks />
        <div className="mt-auto flex flex-col gap-3">
          {/* Large screens: the bell is a menu row above the user. Phones have it in the top bar. */}
          <div className="hidden border-t border-forest-line pt-3 lg:block">
            <Suspense fallback={<NotificationBell reminders={[]} variant="row" />}>
              <Notifications variant="row" />
            </Suspense>
          </div>
          <Suspense fallback={<div className="h-[61px]" />}>
            <UserCard />
          </Suspense>
        </div>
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

/** Every dated vaccination still to give, read once per request for both bells. */
const loadReminders = cache(async () => {
  const user = await getCurrentUser();
  return user?.role === "authority" ? vaccineReminders(todayISO()) : null;
});

/** The bell, with every dated vaccination still to give. */
async function Notifications({ variant }: { variant?: "icon" | "row" }) {
  const reminders = await loadReminders();
  return reminders ? <NotificationBell reminders={reminders} variant={variant} /> : null;
}

async function FarmName() {
  const { farmName } = await readDb();
  return <span className="truncate font-display text-[17px] font-semibold text-white">{farmName}</span>;
}

async function UserCard() {
  const user = await getCurrentUser();
  if (!user) return null;
  return <UserMenu name={user.name} role={user.role === "authority" ? "Authority" : "Staff"} initials={initials(user.name)} />;
}
