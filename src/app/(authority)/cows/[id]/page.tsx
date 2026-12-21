import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CalfSection } from "@/components/calf-section";
import { DeleteCow, HealthRecordForm, PriceForm, RecordActions, VaccinationForm } from "@/components/cow-forms";
import { BackToHerd, milkText } from "@/components/cow-page";
import { Card, ICON_BUTTON, PageSkeleton, PencilIcon, StatusPill } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { getCow, listHealthRecords, listVaccinations } from "@/lib/data/cows";
import { ageFrom, daysBetween, formatDate, todayISO } from "@/lib/dates";
import { cowStatus, dueLabel, VACCINE_DUE_WINDOW_DAYS } from "@/lib/farm";
import type { Vaccination } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/cows/[id]">): Promise<Metadata> {
  const cow = await getCow((await params).id);
  return { title: cow ? `${cow.name} (${cow.tag})` : "Cow" };
}

export default function CowPage({ params, searchParams }: PageProps<"/cows/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <CowDetails params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function CowDetails({ params, searchParams }: Pick<PageProps<"/cows/[id]">, "params" | "searchParams">) {
  await requireAuthority();
  // "Today" (ages, vaccines due) is per request: keep it out of prefetch renders.
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const cow = await getCow(id);
  if (!cow) notFound();
  const [allVaccinations, health] = await Promise.all([listVaccinations(), listHealthRecords(cow.id)]);
  const today = todayISO();
  const status = cowStatus(cow, allVaccinations, today);
  const vaccinations = allVaccinations.filter((v) => v.cowId === cow.id);
  const open = query.add === "health" || query.add === "vaccine" ? query.add : null;
  const self = `/cows/${cow.id}`;
  // ?edit=health:<id> or ?edit=vaccine:<id> opens that record's edit form.
  const [editKind, editId] = typeof query.edit === "string" ? query.edit.split(":") : [];
  const editingHealth = editKind === "health" ? health.find((h) => h.id === editId) : undefined;
  const editingVaccine = editKind === "vaccine" ? vaccinations.find((v) => v.id === editId) : undefined;
  const editHref = (kind: "health" | "vaccine", id: string) => `${self}?edit=${kind}:${id}`;

  // Latest dose of each vaccine, newest first (vaccinations arrive newest first).
  const latest = new Map<string, Vaccination>();
  for (const v of vaccinations) if (!latest.has(v.vaccine)) latest.set(v.vaccine, v);
  const vaccines = [...latest.values()].map((v) => {
    const soon = v.nextDue && daysBetween(today, v.nextDue) <= VACCINE_DUE_WINDOW_DAYS;
    return {
      id: v.id,
      name: v.vaccine,
      given: formatDate(v.date),
      when: soon ? capitalise(dueLabel(v.nextDue!, today)) : `Done · ${formatDate(v.date, { day: "2-digit", month: "short", year: "numeric" })}`,
      soon,
    };
  });

  return (
    <>
      <BackToHerd />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">
            {cow.tag} · {cow.breed}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold sm:text-[34px]">{cow.name}</h1>
            <StatusPill status={status} />
          </div>
        </div>
        <Link href={`${self}/edit`} aria-label={`Edit ${cow.name}`} title="Edit" className={`${ICON_BUTTON} text-brand`}>
          <PencilIcon />
        </Link>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
        <Card aria-label="Details" className="flex min-w-0 flex-col gap-5 p-6">
          <dl className="grid grid-cols-2 gap-3">
            <Tile label="Age" value={ageFrom(cow.birthDate, today)} />
            <Tile label="Avg milk / day" value={milkText(cow)} />
            <Tile label="Last calving" value={cow.lastCalving ? formatDate(cow.lastCalving, { month: "short", year: "numeric" }) : "—"} />
            <Tile label="Shed" value={cow.shed} />
            <Tile label="Bought from" value={cow.source === "farm" ? "Born on farm" : (cow.seller ?? "—")} />
            <Tile label="Bought on" value={cow.boughtOn ? formatDate(cow.boughtOn, { day: "2-digit", month: "short", year: "numeric" }) : "—"} />
          </dl>
          {cow.notes ? <p className="text-sm text-muted">{cow.notes}</p> : null}
          <PriceForm cow={cow} />
          <CalfSection cow={cow} today={today} recordHref={`${self}/edit?preg=yes`} />
        </Card>

        {/* Stays in view while the longer details card scrolls past (side by side only). */}
        <Card
          aria-label="Vaccinations and health"
          className="flex min-w-0 flex-col gap-5 p-6 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto"
        >
          <section className="flex flex-col gap-2.5" aria-labelledby="cow-vaccines">
            <h2 id="cow-vaccines" className="text-[15px] font-semibold">
              Vaccinations
            </h2>
            {vaccines.length ? (
              <ul>
                {vaccines.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line-soft py-2.5 text-sm">
                    <span className="flex min-w-0 flex-col">
                      <span>{v.name}</span>
                      <span className={`text-[13px] ${v.soon ? "font-semibold text-info-fg" : "text-muted"}`}>{v.when}</span>
                    </span>
                    <RecordActions kind="vaccine" id={v.id} name={`${v.name} given ${v.given}`} editHref={editHref("vaccine", v.id)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No vaccinations logged yet.</p>
            )}
          </section>

          <section className="flex flex-col gap-2.5" aria-labelledby="cow-health">
            <h2 id="cow-health" className="text-[15px] font-semibold">
              Health records
            </h2>
            {health.length ? (
              <ul className="flex flex-col gap-2.5">
                {health.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[10px] bg-subtle px-3 py-2.5 text-sm">
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-semibold">{h.title}</span>
                      <span className="text-[13px] text-muted">
                        {formatDate(h.date)}
                        {h.details ? ` · ${h.details}` : ""}
                      </span>
                    </span>
                    <RecordActions kind="health" id={h.id} name={`${h.title} on ${formatDate(h.date)}`} editHref={editHref("health", h.id)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No health records yet.</p>
            )}
          </section>

          <div className="flex flex-wrap gap-2.5">
            <Link href={`${self}?add=health`} scroll={false} className="btn-primary flex-[1_1_150px] whitespace-nowrap">
              Add health record
            </Link>
            <Link href={`${self}?add=vaccine`} scroll={false} className="btn-secondary flex-[1_1_150px] whitespace-nowrap">
              Log vaccination
            </Link>
          </div>

          {editingHealth ? <HealthRecordForm key={editingHealth.id} cow={cow} today={today} closeHref={self} record={editingHealth} /> : null}
          {editingVaccine ? (
            <VaccinationForm
              key={editingVaccine.id}
              cow={cow}
              today={today}
              vaccines={[...new Set(allVaccinations.map((v) => v.vaccine))]}
              closeHref={self}
              record={editingVaccine}
            />
          ) : null}
          {open === "health" ? <HealthRecordForm cow={cow} today={today} closeHref={self} /> : null}
          {open === "vaccine" ? (
            <VaccinationForm cow={cow} today={today} vaccines={[...new Set(allVaccinations.map((v) => v.vaccine))]} closeHref={self} />
          ) : null}
          <div className="border-t border-line-soft pt-4">
            <DeleteCow cow={cow} />
          </div>
        </Card>
      </div>
    </>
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

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
