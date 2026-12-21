import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { expenseMonth } from "@/lib/data/expense-view";
import { todayISO } from "@/lib/dates";

/** One month's expenses (?month=YYYY-MM) as JSON, for the Expenses screen's month switching. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (user?.role !== "authority") return Response.json({ error: "Not signed in" }, { status: 401 });

  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > todayISO().slice(0, 7)) {
    return Response.json({ error: "Bad month" }, { status: 400 });
  }
  return Response.json(await expenseMonth(month), { headers: { "Cache-Control": "private, no-store" } });
}
