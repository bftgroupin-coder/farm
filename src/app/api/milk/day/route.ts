import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { milkDayView } from "@/lib/data/milk-view";
import { isISODate, todayISO } from "@/lib/dates";

/** One day's milk and supply entries (?date=YYYY-MM-DD) as JSON. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (user?.role !== "authority") return Response.json({ error: "Not signed in" }, { status: 401 });

  const date = request.nextUrl.searchParams.get("date") ?? "";
  if (!isISODate(date) || date > todayISO()) return Response.json({ error: "Bad date" }, { status: 400 });
  return Response.json(await milkDayView(date), { headers: { "Cache-Control": "private, no-store" } });
}
