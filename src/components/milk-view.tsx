"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useActionState, useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { deleteMilkEntry, updateMilkEntry } from "@/app/actions/milk";
import { isISODate } from "@/lib/dates";
import { litres, rupees } from "@/lib/format";
import { dayLabel, PERIOD_LABEL, PERIODS, readPeriod, type MilkDay, type Period } from "@/lib/milk-shared";
import { milkQueries, type MilkDayView } from "@/lib/queries/milk";
import { MILK_SESSIONS, type ActionState } from "@/lib/types";
import { SubmitButton } from "./action-form";
import { MilkForm } from "./milk-form";
import { ClickableRow } from "./row-link";
import { ShallowLink } from "./shallow-link";
import { Card, DeleteSummary, Empty, ICON_BUTTON, Kpi, PencilIcon, RowAction, RowActions } from "./ui";
import { ShareReport } from "./share-report";

/**
 * The Milk Production screen. The server hands over the period and day in the
 * URL; switching period (?period=) or opening a day (?day=) only changes the
 * URL and draws from TanStack Query's cache, fetching what isn't there yet.
 */
export function MilkView({ today }: { today: string }) {
  const params = useSearchParams();
  const queryClient = useQueryClient();

  const period = readPeriod(params.get("period") ?? "");
  const asked = params.get("day") ?? "";
  // The day whose entries are open (from any period), if a valid past date.
  const day = isISODate(asked) && asked <= today ? asked : null;

  const href = (p: Period, d: string | null = day) => {
    const q = new URLSearchParams();
    if (p !== "week") q.set("period", p);
    if (d) q.set("day", d);
    return `/milk${q.size ? `?${q}` : ""}`;
  };

  const periodQuery = useQuery({ ...milkQueries.period(period), placeholderData: keepPreviousData });
  const dayQuery = useQuery({ ...milkQueries.day(day ?? today), enabled: !!day });
  const view = periodQuery.data;
  const loading = periodQuery.isPlaceholderData;

  // Have the other periods ready for the tab switch.
  useEffect(() => {
    for (const p of PERIODS) if (p !== period) void queryClient.prefetchQuery(milkQueries.period(p));
  }, [period, queryClient]);

  if (!view) {
    return periodQuery.isError ? (
      <p className="flex flex-wrap items-center gap-3 rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad-fg">
        Couldn’t load milk records.
        <button type="button" className="btn-secondary btn-sm" onClick={() => void periodQuery.refetch()}>
          Try again
        </button>
      </p>
    ) : null;
  }

  const { summary: s, range, milking } = view;
  const perCow = milking && s.daysRecorded ? s.produced / s.daysRecorded / milking : null;
  const suppliedPct = s.produced > 0 ? Math.round((s.supplied / s.produced) * 100) : null;
  const avgRate = s.supplied > 0 ? s.income / s.supplied : null;

  const formDate = day ?? today;
  const morningDone = dayQuery.data && day ? dayQuery.data.milk.some((m) => m.session === "Morning") : (s.days.find((d) => d.date === formDate)?.morning ?? 0) > 0;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">Production &amp; supply records</span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Milk Production</h1>
        </div>
        <nav aria-label="Period" className="flex gap-1 rounded-[10px] bg-track p-1">
          {PERIODS.map((p) => {
            const on = p === period;
            return (
              <ShallowLink
                key={p}
                href={href(p)}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-lg px-4 text-sm no-underline ${
                  on ? "bg-surface font-semibold text-ink shadow-sm hover:text-ink" : "font-medium text-muted hover:text-ink"
                }`}
              >
                {PERIOD_LABEL[p]}
              </ShallowLink>
            );
          })}
        </nav>
      </header>

      <section aria-label="Summary" aria-busy={loading || undefined} className={`stat-grid transition-opacity ${loading ? "opacity-60" : ""}`}>
        <Kpi label="Produced" value={litres(s.produced)} sub={range.label} />
        <Kpi label="Supplied" value={litres(s.supplied)} sub={suppliedPct == null ? range.label : `${suppliedPct}% of production`} />
        <Kpi
          label="Avg per cow"
          value={perCow == null ? "—" : litres(perCow)}
          sub={milking ? `Per day · ${milking} milking ${milking === 1 ? "cow" : "cows"}` : "No cows marked as milking"}
        />
        <Kpi label="Supply income" value={rupees(s.income)} sub={avgRate == null ? range.label : `Avg ₹${avgRate.toFixed(2).replace(/\.00$/, "")} / L`} />
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <Card aria-label="Daily records" className="min-w-0 flex-[3_1_520px] overflow-hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-5">
            <h2 className="flex items-center gap-3 text-xl font-semibold">
              Daily records
              {periodQuery.isFetching ? (
                <span role="status" className="text-xs font-normal text-muted">
                  Updating…
                </span>
              ) : null}
            </h2>
            <span className="flex items-center gap-4">
              <a href={`/milk/report?period=${period}`} download className="text-sm">
                Export
              </a>
              <ShareReport href={`/milk/report?period=${period}`} title={`Milk records – ${({ today: "today", week: "last 7 days", month: "this month" } as const)[period]}`} className="text-sm text-brand underline-offset-2 hover:underline" />
            </span>
          </div>
          {s.produced || s.supplied ? (
            <div className={`transition-opacity ${loading ? "opacity-60" : ""}`}>
              <DailyTable days={[...s.days].reverse()} today={today} picked={day} link={(d) => href(period, d === day ? null : d)} open={(d) => href(period, d)} total={s} />
            </div>
          ) : (
            <div className="px-6 pb-6">
              <Empty>No milk recorded in this period yet ({range.label}).</Empty>
            </div>
          )}
        </Card>

        <div className="flex min-w-0 flex-[2_1_320px] flex-col gap-5">
          {day ? <DayEntries day={day} today={today} view={dayQuery.data} closeHref={href(period, null)} /> : null}
          <Card className="p-6">
            <MilkForm key={formDate} today={today} date={formDate} session={morningDone ? "Evening" : "Morning"} buyers={view.buyers} />
          </Card>
        </div>
      </div>
    </>
  );
}

function DailyTable({
  days,
  today,
  picked,
  link,
  open,
  total,
}: {
  days: MilkDay[];
  today: string;
  picked: string | null;
  /** Opens the day, or closes it if it's the open one. */
  link: (day: string) => string;
  /** Always opens the day. */
  open: (day: string) => string;
  total: { produced: number; supplied: number; income: number };
}) {
  const dash = <span className="text-muted">—</span>;
  const l = (n: number) => (n ? litres(n) : dash);
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[680px] border-collapse text-sm">
        <thead>
          <tr className="bg-subtle">
            <th scope="col" className="th">Date</th>
            <th scope="col" className="th text-right">Morning</th>
            <th scope="col" className="th text-right">Evening</th>
            <th scope="col" className="th text-right">Total</th>
            <th scope="col" className="th">Supplied to</th>
            <th scope="col" className="th text-right">Supplied</th>
            <th scope="col" className="th text-right">Amount</th>
            <th scope="col" className="th text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const on = d.date === picked;
            return (
              <ClickableRow key={d.date} href={link(d.date)} shallow className={`border-t border-line-soft ${on ? "bg-[#eef6ec]" : ""}`}>
                <th scope="row" className="td text-left font-semibold">
                  <ShallowLink
                    href={link(d.date)}
                    aria-current={on ? "true" : undefined}
                    aria-label={`${dayLabel(d.date, today)}: ${on ? "hide" : "show"} entries`}
                    className="text-ink underline decoration-field underline-offset-4 hover:text-brand"
                  >
                    {d.date === today ? "Today" : dayLabel(d.date, today)}
                  </ShallowLink>
                </th>
                <td className="td text-right tabular-nums">{l(d.morning)}</td>
                <td className="td text-right tabular-nums">{l(d.evening)}</td>
                <td className="td text-right font-semibold tabular-nums">{l(d.total)}</td>
                <td className="td text-muted">{d.supplies.length ? d.supplies.map((x) => x.buyer).join(", ") : dash}</td>
                <td className="td text-right tabular-nums">{l(d.supplied)}</td>
                <td className="td text-right tabular-nums">{d.income ? rupees(d.income) : dash}</td>
                <td className="px-4 py-1.5 text-right">
                  <RowActions>
                    <RowAction kind="view" href={open(d.date)} label={`View entries on ${dayLabel(d.date, today)}`} shallow />
                  </RowActions>
                </td>
              </ClickableRow>
            );
          })}
        </tbody>
        {days.length > 1 ? (
          <tfoot>
            <tr className="border-t-2 border-field bg-subtle font-semibold">
              <th scope="row" className="td text-left">Total</th>
              <td className="td text-right tabular-nums">{litres(days.reduce((a, d) => a + d.morning, 0))}</td>
              <td className="td text-right tabular-nums">{litres(days.reduce((a, d) => a + d.evening, 0))}</td>
              <td className="td text-right tabular-nums">{litres(total.produced)}</td>
              <td className="td" />
              <td className="td text-right tabular-nums">{litres(total.supplied)}</td>
              <td className="td text-right tabular-nums">{rupees(total.income)}</td>
              <td className="td" />
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

/** Every entry saved for one day, so a wrong one can be deleted and entered again. */
function DayEntries({ day, today, view, closeHref }: { day: string; today: string; view: MilkDayView | undefined; closeHref: string }) {
  return (
    <Card aria-label={`Entries on ${dayLabel(day, today)}`} className="flex flex-col gap-4 border-2 border-brand p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold">Entries · {day === today ? "Today" : dayLabel(day, today)}</h2>
        <ShallowLink href={closeHref} className="text-sm">
          Close
        </ShallowLink>
      </div>
      {!view ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : view.milk.length || view.supply.length ? (
        <ul className="flex flex-col">
          {view.milk.map((m) => (
            <Entry
              key={m.id}
              day={day}
              id={m.id}
              kind="milk"
              title={`${m.session} milking · ${litres(m.litres)}`}
              detail={[m.fat && `Fat ${m.fat}%`, m.snf && `SNF ${m.snf}%`, `recorded by ${m.by}`].filter(Boolean).join(" · ")}
              editor={(done) => <MilkEntryEdit entry={m} onDone={done} />}
            />
          ))}
          {view.supply.map((r) => (
            <Entry
              key={r.id}
              day={day}
              id={r.id}
              kind="supply"
              title={`Supply to ${r.buyer} · ${litres(r.litres)}`}
              detail={`${rupees(r.litres * r.rate)} at ₹${r.rate} / L · recorded by ${r.by}`}
              editor={(done) => <SupplyEntryEdit entry={r} onDone={done} />}
            />
          ))}
        </ul>
      ) : (
        <Empty>Nothing recorded on this day.</Empty>
      )}
    </Card>
  );
}

function Entry({
  day,
  id,
  kind,
  title,
  detail,
  editor,
}: {
  day: string;
  id: string;
  kind: "milk" | "supply";
  title: string;
  detail: string;
  /** The entry's edit form; `done` closes it. */
  editor: (done: () => void) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const done = useCallback(() => setEditing(false), []);

  async function remove(fd: FormData) {
    // Off the day's list at once; the totals follow when the server answers.
    queryClient.setQueryData<MilkDayView>(milkQueries.day(day).queryKey, (v) => v && { ...v, milk: v.milk.filter((m) => m.id !== id), supply: v.supply.filter((r) => r.id !== id) });
    await deleteMilkEntry(fd);
    await queryClient.invalidateQueries({ queryKey: milkQueries.all });
  }

  return (
    <li className="flex flex-col gap-2 border-b border-line-soft py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[15px] font-semibold">{title}</span>
          <span className="text-[13px] text-muted">{detail}</span>
        </div>
        <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} aria-label={`Edit ${title}`} title={`Edit ${title}`} className={`${ICON_BUTTON} text-brand`}>
          <PencilIcon />
        </button>
      </div>
      {editing ? editor(done) : null}
      <details className="text-sm">
        <DeleteSummary label={`Delete ${title}`} />
        <form action={remove} className="mt-2 flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="kind" value={kind} />
          <span className="text-[13px] text-muted">{kind === "supply" ? "Its income also comes off Profit & Loss." : "Delete this milking?"}</span>
          <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
            Yes, delete it
          </SubmitButton>
        </form>
      </details>
    </li>
  );
}

/** Saves an entry's corrections, then refreshes the milk screen's cached numbers and closes the form. */
function useEntrySave(onDone: () => void) {
  const queryClient = useQueryClient();
  const [state, action] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const result = await updateMilkEntry(prev, fd);
    if (result.ok) {
      await queryClient.invalidateQueries({ queryKey: milkQueries.all });
      onDone();
    }
    return result;
  }, {});
  return [state, action] as const;
}

function EditField({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}

function EditButtons({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      <SubmitButton className="btn-primary btn-sm" pendingText="Saving…">
        Save changes
      </SubmitButton>
      <button type="button" className="btn-secondary btn-sm" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

function EditError({ state }: { state: ActionState }) {
  return state.error ? (
    <p aria-live="polite" className="rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad-fg">
      {state.error}
    </p>
  ) : null;
}

function MilkEntryEdit({ entry, onDone }: { entry: MilkDayView["milk"][number]; onDone: () => void }) {
  const id = useId();
  const [state, action] = useEntrySave(onDone);
  return (
    <form action={action} aria-label={`Edit ${entry.session} milking`} className="flex flex-col gap-3 rounded-xl border-2 border-brand p-4">
      <input type="hidden" name="id" value={entry.id} />
      <input type="hidden" name="kind" value="milk" />
      <div className="grid grid-cols-2 gap-3">
        <EditField id={`${id}-session`} label="Session">
          <select id={`${id}-session`} name="session" defaultValue={entry.session} className="input">
            {MILK_SESSIONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </EditField>
        <EditField id={`${id}-litres`} label="Litres">
          <input id={`${id}-litres`} name="litres" type="number" step="any" min={0.1} required defaultValue={entry.litres} className="input" />
        </EditField>
        <EditField id={`${id}-fat`} label="Fat %">
          <input id={`${id}-fat`} name="fat" type="number" step="any" min={0.1} max={15} defaultValue={entry.fat ?? ""} className="input" />
        </EditField>
        <EditField id={`${id}-snf`} label="SNF %">
          <input id={`${id}-snf`} name="snf" type="number" step="any" min={0.1} max={15} defaultValue={entry.snf ?? ""} className="input" />
        </EditField>
      </div>
      <EditButtons onCancel={onDone} />
      <EditError state={state} />
    </form>
  );
}

function SupplyEntryEdit({ entry, onDone }: { entry: MilkDayView["supply"][number]; onDone: () => void }) {
  const id = useId();
  const [state, action] = useEntrySave(onDone);
  return (
    <form action={action} aria-label={`Edit supply to ${entry.buyer}`} className="flex flex-col gap-3 rounded-xl border-2 border-brand p-4">
      <input type="hidden" name="id" value={entry.id} />
      <input type="hidden" name="kind" value="supply" />
      <div className="grid grid-cols-3 gap-3">
        <EditField id={`${id}-buyer`} label="Buyer">
          <input id={`${id}-buyer`} name="buyer" required maxLength={80} defaultValue={entry.buyer} className="input" />
        </EditField>
        <EditField id={`${id}-litres`} label="Litres">
          <input id={`${id}-litres`} name="litres" type="number" step="any" min={0.1} required defaultValue={entry.litres} className="input" />
        </EditField>
        <EditField id={`${id}-rate`} label="Rate (₹ / L)">
          <input id={`${id}-rate`} name="rate" type="number" step="any" min={0} required defaultValue={entry.rate} className="input" />
        </EditField>
      </div>
      <EditButtons onCancel={onDone} />
      <EditError state={state} />
    </form>
  );
}
