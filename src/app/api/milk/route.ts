import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { milkPeriodView } from "@/lib/data/milk-view";
import { PERIODS, type Period } from "@/lib/milk";

/** One period (?period=today|week|month) of the Milk Production screen as JSON. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (user?.role !== "authority") return Response.json({ error: "Not signed in" }, { status: 401 });

  const period = request.nextUrl.searchParams.get("period") ?? "";
  if (!(PERIODS as readonly string[]).includes(period)) return Response.json({ error: "Bad period" }, { status: 400 });
  return Response.json(await milkPeriodView(period as Period), { headers: { "Cache-Control": "private, no-store" } });
}
