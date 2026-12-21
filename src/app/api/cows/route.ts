import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { herdView } from "@/lib/data/herd-view";

/** The whole herd list as JSON. The Cows screen searches and filters it in the browser. */
export async function GET() {
  // Live data (and ages for today): never prerender.
  await connection();
  const user = await getCurrentUser();
  if (user?.role !== "authority") return Response.json({ error: "Not signed in" }, { status: 401 });
  return Response.json(await herdView(), { headers: { "Cache-Control": "private, no-store" } });
}
