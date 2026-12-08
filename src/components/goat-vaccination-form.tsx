"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { saveGoatVaccination } from "@/app/actions/goat-vaccinations";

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

type Mode = "given" | "plan";

/**
 * Record a dose given to a batch (tick the goats that got it; all are ticked
 * to start), or plan one for later. With `planned`, it marks that planned
 * dose as given: batch and vaccine are fixed.
 */
export function GoatVaccinationForm({
  today,
  batches,
  vaccines,
  givers,
  planned,
}: {
  today: string;
  /** Batches with goats on the farm, newest first. */
  batches: FormBatch[];
  /** Vaccine names to suggest. */
  vaccines: string[];
  /** Vets and staff to suggest for "Given by". */
  givers: string[];
  planned?: PlannedDose;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [mode, setMode] = useState<Mode>("given");
  const [batchId, setBatchId] = useState(planned?.batchId ?? batches[0]?.id ?? "");
  const [day, setDay] = useState(today);
  // Goats left out (sick, pregnant…). Everyone else is ticked.
  const [leftOut, setLeftOut] = useState<Set<string>>(() => new Set());
  const [state, formAction, pending] = useActionState<{ ok?: boolean; error?: string; message?: string }, FormData>(async (prev, fd) => {
    const result = await saveGoatVaccination(prev, fd);
    if (result.ok) {
      setLeftOut(new Set());
      setDay(today);
    }
    return result;
  }, {});

  const batch = batches.find((b) => b.id === batchId);
  // Goats in the batch on the date given; a goat sold that day still counts.
  const goats = useMemo(
    () => (batch?.goats ?? []).filter((g) => g.purchaseDate <= day && (!g.soldOn || g.soldOn >= day)),
    [batch, day],
  );
  const allIds = useMemo(() => goats.map((g) => g.id), [goats]);
  const ticked = allIds.filter((id) => !leftOut.has(id));

  // Clear the typed fields once saved. (Not form.reset(): that would also snap
  // the batch select, which React controls, back to its first option.)
  useEffect(() => {
    if (!state.ok || !formRef.current) return;
    for (const name of ["vaccine", "cost", "nextDue"]) {
      const el = formRef.current.elements.namedItem(name);
      if (el instanceof HTMLInputElement) el.value = "";
    }
  }, [state]);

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

  if (!batches.length && !planned) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Record vaccination</h2>
        <p className="text-sm text-muted">
          There are no goats on the farm. <Link href="/goats">Add a batch</Link> first.
        </p>
      </div>
    );
  }

  const giving = planned || mode === "given";

  return (
    <form ref={formRef} onSubmit={submit} aria-label={planned ? "Mark dose done" : "Record vaccination"} className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{planned ? "Mark dose done" : "Record vaccination"}</h2>
        {planned ? (
          <Link href="/goats/vaccination" scroll={false} className="text-sm">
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

      {planned ? (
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
              <input id="v-by" name="by" list="v-givers" maxLength={80} placeholder="Vet or staff" autoComplete="off" className="input" />
              <datalist id="v-givers">
                {givers.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </Field>
            <Field label="Cost (₹)" htmlFor="v-cost">
              <input id="v-cost" name="cost" type="number" min={1} step="any" inputMode="decimal" placeholder="0" className="input" />
            </Field>
          </div>
          <Field label="Next dose due (optional)" htmlFor="v-next">
            <input id="v-next" name="nextDue" type="date" min={day} className="input" />
          </Field>
          <p className="-mt-1.5 text-xs text-muted">A cost is added to Expenses as Veterinary &amp; medicine for Goats. A next dose date adds it to the schedule.</p>
        </>
      ) : (
        <Field label="Due on" htmlFor="v-due">
          <input id="v-due" name="due" type="date" required min={today} defaultValue={today} className="input" />
        </Field>
      )}

      <p aria-live="polite" className="text-sm empty:hidden">
        {state.error ? (
          <span className="block rounded-lg bg-bad-bg px-3 py-2 text-bad-fg">{state.error}</span>
        ) : state.ok && state.message ? (
          <span className="block rounded-lg bg-ok-bg px-3 py-2 text-ok-fg">{state.message}</span>
        ) : null}
      </p>

      <button type="submit" disabled={pending || (giving && ticked.length === 0)} className="btn-primary min-h-12">
        {pending ? "Saving…" : planned ? "Mark done" : mode === "plan" ? "Plan dose" : "Save vaccination"}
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
