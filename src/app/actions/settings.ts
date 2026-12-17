"use server";

import { requireAuthority } from "@/lib/auth";
import { resetOption, saveOptions } from "@/lib/data/settings";
import { FormError } from "@/lib/form";
import { LISTS, MAX_ITEM_LENGTH, MAX_LIST_ITEMS, NUMBERS, cleanList, type FarmOptions, type ListKey } from "@/lib/options";
import type { ActionState } from "@/lib/types";
import { run } from "./run";

function listFor(fd: FormData) {
  const key = String(fd.get("key") ?? "");
  const list = LISTS.find((l) => l.key === key);
  if (!list) throw new FormError("Unknown list.");
  return list;
}

/** Save one dropdown list. The form sends the whole list as JSON. */
export async function saveList(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const list = listFor(fd);
    let raw: unknown;
    try {
      raw = JSON.parse(String(fd.get("values") ?? "[]"));
    } catch {
      throw new FormError("The list could not be read. Reload the page and try again.");
    }
    if (!Array.isArray(raw) || raw.some((v) => typeof v !== "string")) throw new FormError("The list could not be read.");

    const values = cleanList(raw as string[]);
    const tooLong = values.find((v) => v.length > MAX_ITEM_LENGTH);
    if (tooLong) throw new FormError(`"${tooLong.slice(0, 20)}…" is too long (max ${MAX_ITEM_LENGTH} characters).`);
    if (values.length > MAX_LIST_ITEMS) throw new FormError(`A list can have at most ${MAX_LIST_ITEMS} items.`);
    for (const must of list.locked ?? []) {
      if (!values.some((v) => v.toLowerCase() === must.toLowerCase())) values.push(must);
    }
    if (list.required && values.length === 0) throw new FormError(`${list.label} needs at least one item.`);

    await saveOptions({ [list.key]: values } as Pick<FarmOptions, ListKey>);
    return `${list.label} saved.`;
  });
}

/** Put one list back to how the app started. */
export async function resetList(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const list = listFor(fd);
    await resetOption(list.key);
    return `${list.label} reset to the defaults.`;
  });
}

/** Save the numbers (pregnancy length, reminder days). */
export async function saveNumbers(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAuthority();
  return run(async () => {
    const changes: Partial<FarmOptions> = {};
    for (const n of NUMBERS) {
      const v = Number(String(fd.get(n.key) ?? "").trim());
      if (!Number.isInteger(v) || v < n.min || v > n.max) {
        throw new FormError(`${n.label} must be a whole number from ${n.min} to ${n.max}.`);
      }
      changes[n.key] = v;
    }
    await saveOptions(changes);
    return "Saved.";
  });
}
