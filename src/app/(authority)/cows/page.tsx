import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CowFilters } from "@/components/cow-filters";
import { AddCowForm, DeleteCow, EditCowForm, HealthRecordForm, PriceForm, VaccinationForm } from "@/components/cow-forms";
import { Card, Empty, PageSkeleton, StatusPill } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { listCows, listHealthRecords, listVaccinations } from "@/lib/data/cows";
import { ageFrom, daysBetween, formatDate, todayISO } from "@/lib/dates";
import { cowStatus, dueLabel, VACCINE_DUE_WINDOW_DAYS, type DisplayStatus } from "@/lib/farm";
import { litres, rupees } from "@/lib/format";
import type { Cow, HealthRecord, Vaccination } from "@/lib/types";

export const metadata: Metadata = { title: "Cows" };

const STATUS_FILTERS = ["Healthy", "Under treatment", "Sick", "Vaccine due", "Dry", "Heifer"] as const satisfies readonly DisplayStatus[];

/** What the page is showing beside the herd: a form to add a cow, or a form for the selected cow. */
type Panel = "cow" | "edit" | "health" | "vaccine";
const PANELS: readonly string[] = ["cow", "edit", "health", "vaccine"] satisfies Panel[];

export default function CowsPage({ searchParams }: PageProps<"/cows">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <Herd searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

interface Row {
  cow: Cow;
  status: DisplayStatus;
}

async function Herd({ searchParams }: { searchParams: PageProps<"/cows">["searchParams"] }) {
  await requireAuthority();
  const [cows, vaccinations, params] = await Promise.all([listCows(), listVaccinations(), searchParams]);
  const today = todayISO();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const q = one(params.q).trim();
  const status = (STATUS_FILTERS as readonly string[]).includes(one(params.status)) ? one(params.status) : "";
  const shed = one(params.shed);
  const panelParam = one(params.add);
  const panel = (cows.length === 0 ? "cow" : PANELS.includes(panelParam) ? panelParam : null) as Panel | null;

  const rows: Row[] = cows.map((cow) => ({ cow, status: cowStatus(cow, vaccinations, today) }));
  const needle = q.toLowerCase();
  const shown = rows.filter(
    (r) =>
      (!needle || r.cow.tag.toLowerCase().includes(needle) || r.cow.name.toLowerCase().includes(needle)) &&
      (!status || r.status === status) &&
      (!shed || r.cow.shed === shed),
  );
  const sheds = [...new Set(cows.map((c) => c.shed).filter((s) => s && s !== "—"))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

  // The cow named in the URL, even if the filters hide her; else the first one listed.
  const picked = rows.find((r) => r.cow.id === one(params.cow)) ?? shown[0];
  const health = picked ? await listHealthRecords(picked.cow.id) : [];

  /** This page's URL with the current filters and selection, plus or minus some params. */
  const href = (extra: Record<string, string | undefined> = {}) => {
    const all: Record<string, string | undefined> = { q, status, shed, cow: picked?.cow.id, ...extra };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    return `/cows${p.size ? `?${p}` : ""}`;
  };

  const milking = cows.filter((c) => c.lactation === "Milking").length;
  const dry = cows.filter((c) => c.lactation === "Dry").length;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">
            {cows.length} {cows.length === 1 ? "cow" : "cows"} · {milking} milking · {dry} dry
          </span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">Cows</h1>
        </div>
        {panel === "cow" ? null : (
          <Link href={href({ add: "cow" })} scroll={false} className="btn-primary">
            Add cow
          </Link>
        )}
      </header>

      {panel === "cow" ? <AddCowForm sheds={sheds} today={today} closeHref={cows.length ? href() : undefined} /> : null}

      {cows.length ? (
        <>
          <CowFilters q={q} status={status} shed={shed} statuses={STATUS_FILTERS} sheds={sheds} cow={picked?.cow.id} />

          <div className="flex flex-wrap items-start gap-5">
            <section aria-label="Herd list" className="card min-w-0 flex-[3_1_520px] overflow-x-auto">
              {shown.length ? (
                <table className="w-full min-w-[740px] border-collapse text-sm">
                  <thead>
                    <tr className="bg-subtle">
                      <th scope="col" className="th">Tag</th>
                      <th scope="col" className="th">Name</th>
                      <th scope="col" className="th">Breed</th>
                      <th scope="col" className="th">Age</th>
                      <th scope="col" className="th">Status</th>
                      <th scope="col" className="th">Avg milk / day</th>
                      <th scope="col" className="th text-right">Price</th>
                      <th scope="col" className="th">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(({ cow, status }) => {
                      const on = cow.id === picked?.cow.id;
                      return (
                        <tr key={cow.id} aria-current={on ? "true" : undefined} className={`border-t border-line-soft ${on ? "bg-[#eef6ec]" : "bg-surface"}`}>
                          <td className="td font-semibold">{cow.tag}</td>
                          <td className="td">{cow.name}</td>
                          <td className="td text-muted">{cow.breed}</td>
                          <td className="td text-muted">{ageFrom(cow.birthDate, today)}</td>
                          <td className="td">
                            <StatusPill status={status} />
                          </td>
                          <td className="td tabular-nums">{milkText(cow)}</td>
                          <td className={`td whitespace-nowrap text-right tabular-nums ${cow.price != null ? "font-semibold" : "italic text-muted"}`}>
                            {cow.price != null ? rupees(cow.price) : "Not set"}
                          </td>
                          <td className="px-4 py-2 text-right">
                            <Link href={href({ cow: cow.id })} scroll={false} aria-label={`View ${cow.name}`} className="btn-secondary btn-sm">
                              View
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="p-5">
                  <Empty>No cows match these filters.</Empty>
                </div>
              )}
            </section>

            {picked ? (
              <CowPanel
                key={picked.cow.id}
                row={picked}
                vaccinations={vaccinations.filter((v) => v.cowId === picked.cow.id)}
                allVaccines={[...new Set(vaccinations.map((v) => v.vaccine))]}
                health={health}
                sheds={sheds}
                today={today}
                panel={panel === "cow" ? null : panel}
                href={href}
              />
            ) : null}
          </div>
        </>
      ) : null}
    </>
  );
}

function CowPanel({
  row: { cow, status },
  vaccinations,
  allVaccines,
  health,
  sheds,
  today,
  panel,
  href,
}: {
  row: Row;
  vaccinations: Vaccination[];
  allVaccines: string[];
  health: HealthRecord[];
  sheds: string[];
  today: string;
  panel: Exclude<Panel, "cow"> | null;
  href: (extra?: Record<string, string | undefined>) => string;
}) {
  const close = href({ add: undefined });

  // Latest dose of each vaccine, newest first (vaccinations arrive newest first).
  const latest = new Map<string, Vaccination>();
  for (const v of vaccinations) if (!latest.has(v.vaccine)) latest.set(v.vaccine, v);
  const vaccines = [...latest.values()].map((v) => {
    const soon = v.nextDue && daysBetween(today, v.nextDue) <= VACCINE_DUE_WINDOW_DAYS;
    return {
      id: v.id,
      name: v.vaccine,
      when: soon ? capitalise(dueLabel(v.nextDue!, today)) : `Done · ${formatDate(v.date, { day: "2-digit", month: "short", year: "numeric" })}`,
      soon,
    };
  });

  return (
    <Card as="aside" aria-label="Selected cow" className="flex min-w-0 flex-[2_1_340px] flex-col gap-5 p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">
            {cow.tag} · {cow.breed}
          </span>
          <h2 className="text-[26px] font-semibold">{cow.name}</h2>
        </div>
        <StatusPill status={status} />
      </div>

      <dl className="grid grid-cols-2 gap-3">
        <Tile label="Age" value={ageFrom(cow.birthDate, today)} />
        <Tile label="Avg milk / day" value={milkText(cow)} />
        <Tile label="Last calving" value={cow.lastCalving ? formatDate(cow.lastCalving, { month: "short", year: "numeric" }) : "—"} />
        <Tile label="Shed" value={cow.shed} />
      </dl>
      {cow.notes ? <p className="text-sm text-muted">{cow.notes}</p> : null}

      <PriceForm cow={cow} />

      <section className="flex flex-col gap-2.5" aria-labelledby="cow-vaccines">
        <h3 id="cow-vaccines" className="text-[15px] font-semibold">
          Vaccinations
        </h3>
        {vaccines.length ? (
          <ul>
            {vaccines.map((v) => (
              <li key={v.id} className="flex justify-between gap-3 border-b border-line-soft py-2.5 text-sm">
                <span>{v.name}</span>
                <span className={v.soon ? "font-semibold text-info-fg" : "text-muted"}>{v.when}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No vaccinations logged yet.</p>
        )}
      </section>

      <section className="flex flex-col gap-2.5" aria-labelledby="cow-health">
        <h3 id="cow-health" className="text-[15px] font-semibold">
          Health records
        </h3>
        {health.length ? (
          <ul className="flex flex-col gap-2.5">
            {health.map((h) => (
              <li key={h.id} className="flex flex-col gap-0.5 rounded-[10px] bg-subtle px-3 py-2.5 text-sm">
                <span className="font-semibold">{h.title}</span>
                <span className="text-[13px] text-muted">
                  {formatDate(h.date)}
                  {h.details ? ` · ${h.details}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No health records yet.</p>
        )}
      </section>

      <div className="flex flex-wrap gap-2.5">
        <Link href={href({ add: "health" })} scroll={false} className="btn-primary flex-[1_1_140px]">
          Add health record
        </Link>
        <Link href={href({ add: "vaccine" })} scroll={false} className="btn-secondary flex-[1_1_140px]">
          Log vaccination
        </Link>
      </div>

      {panel === "health" ? <HealthRecordForm cow={cow} today={today} closeHref={close} /> : null}
      {panel === "vaccine" ? <VaccinationForm cow={cow} today={today} vaccines={allVaccines} closeHref={close} /> : null}
      {panel === "edit" ? <EditCowForm cow={cow} sheds={sheds} today={today} closeHref={close} /> : null}

      <div className="flex flex-wrap items-start justify-between gap-3 border-t border-line-soft pt-4">
        {panel === "edit" ? null : (
          <Link href={href({ add: "edit" })} scroll={false} className="text-sm">
            Edit details
          </Link>
        )}
        <DeleteCow cow={cow} />
      </div>
    </Card>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[10px] bg-subtle p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function milkText(cow: Cow) {
  return cow.lactation === "Milking" && cow.avgMilk != null ? litres(cow.avgMilk) : "—";
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
