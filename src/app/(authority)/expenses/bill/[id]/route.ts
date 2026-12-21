import { requireAuthority } from "@/lib/auth";
import { readBill } from "@/lib/bill-storage";
import { getExpense } from "@/lib/data/expenses";

/** An expense's bill photo or PDF, for the owner only (from Cloudinary or data/uploads). */
export async function GET(_request: Request, ctx: RouteContext<"/expenses/bill/[id]">) {
  await requireAuthority();
  const { id } = await ctx.params;
  const expense = await getExpense(id);
  if (!expense?.bill) return new Response("No bill for this expense.", { status: 404 });

  const body = await readBill(expense.bill);
  if (!body) return new Response("The bill file is missing.", { status: 404 });
  const name = expense.bill.name.replace(/[^\w.\- ]/g, "_");
  return new Response(body, {
    headers: {
      "Content-Type": expense.bill.type,
      "Content-Disposition": `inline; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
