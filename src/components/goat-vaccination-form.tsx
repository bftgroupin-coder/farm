"use client";

import Link from "next/link";
import { startTransition, useActionState, useMemo, useState, type FormEvent } from "react";
import { editGoatVaccination, saveGoatVaccination } from "@/app/actions/goat-vaccinations";

export interface FormBatch {
  id: string;
  name: string;
  goats: { id: string; tag: string; purchaseDate: string; soldOn?: string }[];
}

export interface PlannedDose {
  id: string;
  batchId: string;
  vaccine: string;
  dueText: string;
}

/** A dose to edit, as saved. */
export interface EditDose {
  id: string;
  batchId: string;
  vaccine: string;
  /** Set on a planned dose. */
  due?: string;
  /** Set on a given dose. */
  given?: { date: string; goatIds: string[]; by: string; cost: number | null };
}

type Mode = "given" | "plan";

/**
 * Record a dose given to a batch (tick the goats that got it; all are ticked
 * to start), or plan one for later. With `planned`, it marks that planned
 * dose as given: batch and vaccine are fixed. With `edit`, it changes a saved
 * dose: the batch is fixed, and a given dose keeps its goats ticked as saved.
 */
export function GoatVaccinationForm({
  today,
  batches,
  vaccines,
  givers,
  planned,
  edit,
  asPage = false,
}: {
  today: string;
  /** Batches with goats on the farm, newest first. */
  batches: FormBatch[];
  /** Vaccine names to suggest. */
  vaccines: string[];
  /** Vets and staff to suggest for "Given by". */
  givers: string[];
  planned?: PlannedDose;
  edit?: EditDose;
  /** The form is the whole page: its title is the page heading. */
  asPage?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(edit && !edit.given ? "plan" : "given");
  const [batchId, setBatchId] = useState(edit?.batchId ?? planned?.batchId ?? batches[0]?.id ?? "");
  const [day, setDay] = useState(edit?.given?.date ?? today);
  // Goats left out (sick, pregnant…). Everyone else is ticked. Editing: those not given the dose.
  const [leftOut, setLeftOut] = useState<Set<string>>(() => {
    if (!edit?.given) return new Set();
    const given = new Set(edit.given.goatIds);
    return new Set((batches.find((b) => b.id === edit.batchId)?.goats ?? []).filter((g) => !given.has(g.id)).map((g) => g.id));
  });
  // Once saved, the action goes back to the schedule with its message.
  const [state, formAction, pending] = useActionState(edit ? editGoatVaccination : saveGoatVaccination, {});

  const batch = batches.find((b) => b.id === batchId);
  // Goats in the batch on the date given; a goat sold that day still counts.
  const goats = useMemo(
    () => (batch?.goats ?? []).filter((g) => g.purchaseDate <= day && (!g.soldOn || g.soldOn >= day)),
    [batch, day],
  );
  const allIds = useMemo(() => goats.map((g) => g.id), [goats]);
  const ticked = allIds.filter((id) => !leftOut.has(id));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  const toggle = (id: string) =>
    setLeftOut((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const Title = asPage ? "h1" : "h2";
  const titleClass = asPage ? "text-3xl font-semibold sm:text-[34px]" : "text-xl font-semibold";

  if (!batches.length && !planned && !edit) {
    return (
      <div className="flex flex-col gap-3">
        <Title className={titleClass}>Record vaccination</Title>
        <p className="text-sm text-muted">
          There are no goats on the farm. <Link href="/goats">Add a batch</Link> first.
        </p>
      </div>
    );
  }

  const giving = planned || mode === "given";
  const heading = edit ? (edit.given ? "Edit vaccination" : "Edit planned dose") : planned ? "Mark dose done" : "Record vaccination";

  return (
    <form onSubmit={submit} aria-label={heading} className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Title className={titleClass}>{heading}</Title>
        {planned || edit ? (
          <Link href="/goats/vaccination" className="text-sm">
            Cancel
          </Link>
        ) : (
          <div role="radiogroup" aria-label="What to record" className="flex gap-1 rounded-[10px] bg-track p-1">
            {(["given", "plan"] as const).map((m) => (
              <label
                key={m}
                className="flex min-h-9 cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-muted has-checked:bg-surface has-checked:font-semibold has-checked:text-ink has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-brand"
              >
                <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
                {m === "given" ? "Given" : "Plan"}
              </label>
            ))}
          </div>
        )}
      </div>

      {edit ? (
        <>
          <input type="hidden" name="editId" value={edit.id} />
          <p className="rounded-xl bg-subtle px-4 py-3 text-sm">
            Batch: <span className="font-semibold">{batch?.name ?? "this batch"}</span>
          </p>
          <Field label="Vaccine" htmlFor="v-vaccine">
            <input id="v-vaccine" name="vaccine" list="v-vaccines" required maxLength={80} defaultValue={edit.vaccine} autoComplete="off" className="input" />
            <datalist id="v-vaccines">
              {vaccines.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </Field>
        </>
      ) : planned ? (
        <>
          <input type="hidden" name="plannedId" value={planned.id} />
          <p className="rounded-xl bg-subtle px-4 py-3 text-sm">
            <span className="font-semibold">{planned.vaccine}</span> for <span className="font-semibold">{batch?.name ?? "this batch"}</span>{" "}
            <span className="text-muted">· {planned.dueText}</span>
          </p>
        </>
      ) : (
        <>
          <Field label="Batch" htmlFor="v-batch">
            <select
              id="v-batch"
              name="batchId"
              value={batchId}
              onChange={(e) => {
                setBatchId(e.target.value);
                setLeftOut(new Set());
              }}
              className="input"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · {b.goats.filter((g) => !g.soldOn).length} {b.goats.filter((g) => !g.soldOn).length === 1 ? "goat" : "goats"}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vaccine" htmlFor="v-vaccine">
            <input id="v-vaccine" name="vaccine" list="v-vaccines" required maxLength={80} placeholder="e.g. PPR" autoComplete="off" className="input" />
            <datalist id="v-vaccines">
              {vaccines.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </Field>
        </>
      )}

      {giving ? (
        <>
          <Field label="Date given" htmlFor="v-date">
            <input
              id="v-date"
              name="date"
              type="date"
              required
              max={today}
              value={day}
              onChange={(e) => {
                setDay(e.target.value || today);
                setLeftOut(new Set());
              }}
              className="input"
            />
          </Field>

          <fieldset className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <legend className="label">Goats given the dose</legend>
              <span className="text-[13px] text-muted" aria-live="polite">
                {ticked.length} of {goats.length} ticked
              </span>
            </div>
            {goats.length ? (
              <>
                <p className="text-xs text-muted">Untick any goat left out (sick, pregnant, away).</p>
                <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-line p-2">
                  {goats.map((g) => (
                    <label
                      key={g.id}
                      className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm tabular-nums has-checked:border-brand has-checked:bg-ok-bg has-focus-visible:outline-2 has-focus-visible:outline-brand"
                    >
                      <input type="checkbox" name="goat" value={g.id} checked={!leftOut.has(g.id)} onChange={() => toggle(g.id)} className="size-4 accent-brand" />
                      {g.tag}
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setLeftOut(leftOut.size ? new Set() : new Set(allIds))}
                  className="self-start text-sm font-semibold text-brand underline hover:text-brand-dark"
                >
                  {leftOut.size ? "Tick all" : "Untick all"}
                </button>
              </>
            ) : (
              <p className="rounded-xl bg-subtle px-4 py-3 text-sm text-muted">No goats were in this batch on that date.</p>
            )}
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Given by" htmlFor="v-by">
              <input id="v-by" name="by" list="v-givers" maxLength={80} placeholder="Vet or staff" autoComplete="off" defaultValue={edit?.given?.by} className="input" />
              <datalist id="v-givers">
                {givers.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </Field>
            <Field label="Cost (₹)" htmlFor="v-cost">
              <input id="v-cost" name="cost" type="number" min={1} step="any" inputMode="decimal" placeholder="0" defaultValue={edit?.given?.cost ?? undefined} className="input" />
            </Field>
          </div>
          {edit ? (
            <p className="-mt-1.5 text-xs text-muted">The cost is kept in step with its Veterinary &amp; medicine expense. Clear it to take it off Expenses.</p>
          ) : (
            <>
              <Field label="Next dose due (optional)" htmlFor="v-next">
                <input id="v-next" name="nextDue" type="date" min={day} className="input" />
              </Field>
              <p className="-mt-1.5 text-xs text-muted">A cost is added to Expenses as Veterinary &amp; medicine for Goats. A next dose date adds it to the schedule.</p>
            </>
          )}
        </>
      ) : (
        <Field label="Due on" htmlFor="v-due">
          <input id="v-due" name="due" type="date" required min={edit ? undefined : today} defaultValue={edit?.due ?? today} className="input" />
        </Field>
      )}

      <p aria-live="polite" className="text-sm empty:hidden">
        {state.error ? (
          <span className="block rounded-lg bg-bad-bg px-3 py-2 text-bad-fg">{state.error}</span>
        ) : null}
      </p>

      <button type="submit" disabled={pending || (giving && ticked.length === 0)} className="btn-primary min-h-12">
        {pending ? "Saving…" : edit ? "Save changes" : planned ? "Mark done" : mode === "plan" ? "Plan dose" : "Save vaccination"}
      </button>
    </form>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}
