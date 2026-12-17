"use client";

import { useActionState, useState, type KeyboardEvent } from "react";
import { resetList, saveList } from "@/app/actions/settings";
import { SubmitButton } from "@/components/action-form";
import type { ActionState } from "@/lib/types";

function Message({ state }: { state: ActionState }) {
  return (
    <p aria-live="polite" className="empty:hidden text-sm">
      {state.error ? (
        <span className="block rounded-lg bg-bad-bg px-3 py-2 text-bad-fg">{state.error}</span>
      ) : state.ok && state.message ? (
        <span className="block rounded-lg bg-ok-bg px-3 py-2 text-ok-fg">{state.message}</span>
      ) : null}
    </p>
  );
}

/**
 * Edit one dropdown list: remove items with ×, add with the box, then Save.
 * `locked` items (used by the app itself) can't be removed.
 */
export function ListEditor({
  listKey,
  label,
  values,
  locked = [],
  isDefault,
}: {
  listKey: string;
  label: string;
  values: string[];
  locked?: string[];
  isDefault: boolean;
}) {
  const [items, setItems] = useState(values);
  const [draft, setDraft] = useState("");
  // When the saved list changes (saved or reset), start again from it.
  const [saved, setSaved] = useState(values);
  if (saved !== values && JSON.stringify(saved) !== JSON.stringify(values)) {
    setSaved(values);
    setItems(values);
  }
  const [state, formAction] = useActionState(saveList, {});
  const [resetState, resetAction] = useActionState(resetList, {});

  const isLocked = (v: string) => locked.some((l) => l.toLowerCase() === v.toLowerCase());
  const changed = JSON.stringify(items) !== JSON.stringify(values);
  const id = `list-${listKey}`;

  function add() {
    const v = draft.trim().replace(/\s+/g, " ");
    if (!v) return;
    if (!items.some((x) => x.toLowerCase() === v.toLowerCase())) setItems([...items, v]);
    setDraft("");
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      // Enter adds the item instead of submitting the form.
      e.preventDefault();
      add();
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <form action={formAction} className="flex flex-col gap-3" aria-label={label}>
        <input type="hidden" name="key" value={listKey} />
        <input type="hidden" name="values" value={JSON.stringify(items)} />

        {items.length ? (
          <ul className="flex flex-wrap gap-2" aria-label={`${label}: current items`}>
            {items.map((v) => (
              <li key={v} className="flex items-center gap-1 rounded-full border border-line bg-subtle py-1 pr-1 pl-3 text-sm">
                <span>{v}</span>
                {isLocked(v) ? (
                  <span className="px-2 text-xs text-muted" title="Used by the app, can't be removed">
                    fixed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setItems(items.filter((x) => x !== v))}
                    aria-label={`Remove ${v}`}
                    className="flex size-7 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-bad-bg hover:text-bad-fg"
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No items yet.</p>
        )}

        <div className="flex flex-wrap gap-2">
          <label htmlFor={`${id}-add`} className="sr-only">
            Add to {label}
          </label>
          <input
            id={`${id}-add`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            maxLength={60}
            placeholder="Type a new item"
            autoComplete="off"
            className="input min-w-0 flex-[1_1_200px]"
          />
          <button type="button" onClick={add} disabled={!draft.trim()} className="btn-secondary">
            Add
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton className="btn-primary">Save</SubmitButton>
          {changed ? (
            <>
              <button type="button" onClick={() => setItems(values)} className="btn-secondary">
                Undo changes
              </button>
              <span className="text-sm text-warn-fg">Not saved yet</span>
            </>
          ) : null}
        </div>
        <Message state={state} />
      </form>

      {isDefault ? null : (
        <form action={resetAction} className="flex flex-col gap-2">
          <input type="hidden" name="key" value={listKey} />
          <SubmitButton className="self-start text-sm text-muted underline hover:text-ink" pendingText="Resetting…">
            Reset to defaults
          </SubmitButton>
          <Message state={resetState} />
        </form>
      )}
    </div>
  );
}
