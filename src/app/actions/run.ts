import "server-only";
import { revalidatePath } from "next/cache";
import { FormError } from "@/lib/form";
import type { ActionState } from "@/lib/types";

/**
 * Wraps a server action body: turns validation errors into a message for the
 * form and refreshes every page so totals stay in sync.
 */
export async function run(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const message = await fn();
    revalidatePath("/", "layout");
    return { ok: true, message: message || "Saved." };
  } catch (err) {
    if (err instanceof FormError) return { ok: false, error: err.message };
    throw err;
  }
}
