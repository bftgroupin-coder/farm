import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireAuthority } from "@/lib/auth";
import { getExpense } from "@/lib/data/expenses";
import { UPLOAD_DIR } from "@/lib/db";

/** An expense's bill photo or PDF, for the owner only. */
export async function GET(_request: Request, ctx: RouteContext<"/expenses/bill/[id]">) {
  await requireAuthority();
  const { id } = await ctx.params;
  const expense = await getExpense(id);
  if (!expense?.bill) return new Response("No bill for this expense.", { status: 404 });

  let body: Buffer;
  try {
    // basename: the stored name never leaves the uploads folder.
    body = await readFile(path.join(UPLOAD_DIR, path.basename(expense.bill.file)));
  } catch {
    return new Response("The bill file is missing.", { status: 404 });
  }
  const name = expense.bill.name.replace(/[^\w.\- ]/g, "_");
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": expense.bill.type,
      "Content-Disposition": `inline; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
