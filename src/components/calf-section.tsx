import Link from "next/link";
import { markCalfBorn, undoCalfStep } from "@/app/actions/cows";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CalfSaleForm } from "@/components/calf-sale-form";
import { Pill, type PillTone } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { CALF_STAGE_LABEL, currentPregnancy, owesCalfToSeller } from "@/lib/farm";
import { rupees } from "@/lib/format";
import { CALF_SEXES, CALF_STAGES, type CalfStage, type Cow } from "@/lib/types";

export const STAGE_TONE: Record<CalfStage | "none", PillTone> = {
  none: "neutral",
  pregnant: "info",
  born: "warn",
  offered: "violet",
  sold: "ok",
};

/** The calf stage pill shown under a cow's status in the herd list. */
export function CalfStagePill({ stage }: { stage: CalfStage | "none" }) {
  return <Pill tone={STAGE_TONE[stage]}>{CALF_STAGE_LABEL[stage]}</Pill>;
}

const day = (iso?: string) => (iso ? formatDate(iso, { day: "2-digit", month: "short", year: "numeric" }) : undefined);

/**
 * The selected cow's pregnancy and what happens to the calf: the steps from
 * pregnant to sold, who the calf goes to, and the action for the next step.
 */
export function CalfSection({ cow, today, recordHref }: { cow: Cow; today: string; recordHref: string }) {
  const p = currentPregnancy(cow);
  const stage = p?.stage ?? "none";
  const farm = cow.source === "farm";
  const toSeller = owesCalfToSeller(cow);
  const headline = stage === "born" ? "Calf born" : stage === "offered" ? "Calf offered to seller" : CALF_STAGE_LABEL[stage];

  return (
    <section aria-labelledby="cow-calf" className="flex flex-col gap-3.5 rounded-xl border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id="cow-calf" className="text-[15px] font-semibold">
          Pregnancy &amp; calf
        </h3>
        <Pill tone={STAGE_TONE[stage]}>{headline}</Pill>
      </div>

      {!p ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-[13px] text-muted">{cow.name} is not pregnant now.</span>
          <Link href={recordHref} scroll={false} className="btn-secondary">
            Record pregnancy
          </Link>
        </div>
      ) : (
        <>
          <Steps stage={p.stage} due={day(p.due)} born={day(p.calf?.born)} offered={day(p.offeredOn)} sold={day(p.sale?.date)} />

          {/* Side by side when the panel is wide enough, else stacked so names don't break mid-word. */}
          <div className="@container">
            <div className="flex flex-col items-stretch gap-1.5 @md:flex-row">
              <FlowBox label="Seller" value={farm ? "Born on farm" : (cow.seller ?? "—")} />
              <Arrow />
              <FlowBox label="Mother" value={cow.name} />
              <Arrow />
              <FlowBox label="Calf" value={p.calf ? `${p.calf.sex} · ${day(p.calf.born)}` : `Due ${day(p.due)}`} calf />
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-[10px] border border-dashed border-[#9bb596] px-3 py-2.5 text-[13px] text-brand-dark">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none text-brand">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
            </svg>
            <span>{returnLine(cow)}</span>
          </div>

          {p.stage === "pregnant" ? (
            <ActionForm action={markCalfBorn} aria-label={`${cow.name}'s calf born`} className="flex flex-col gap-2.5 border-t border-line-soft pt-3">
              <input type="hidden" name="cowId" value={cow.id} />
              <div className="flex flex-wrap gap-2.5">
                <div className="flex flex-[1_1_120px] flex-col gap-1.5">
                  <label htmlFor="calf-born" className="label">
                    Born on
                  </label>
                  <input id="calf-born" name="bornOn" type="date" required max={today} defaultValue={today} className="input" />
                </div>
                <div className="flex flex-[1_1_120px] flex-col gap-1.5">
                  <label htmlFor="calf-sex" className="label">
                    Calf
                  </label>
                  <select id="calf-sex" name="sex" defaultValue="Female" className="input">
                    {CALF_SEXES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
              <SubmitButton className="btn-primary w-full">Mark calf born</SubmitButton>
            </ActionForm>
          ) : null}

          {p.stage === "born" || p.stage === "offered" ? (
            <CalfSaleForm
              cowId={cow.id}
              cowName={cow.name}
              seller={toSeller ? cow.seller! : null}
              agreedPrice={cow.agreedCalfPrice}
              canOffer={p.stage === "born" && toSeller}
            />
          ) : null}

          {p.stage === "sold" && p.sale ? (
            <div role="status" className="flex flex-col gap-1.5 rounded-[10px] bg-[#eef6ec] p-3.5">
              <span className="text-[15px] font-semibold text-ok-fg">
                Calf sold to {p.sale.buyer} for {rupees(p.sale.amount)}
              </span>
              <span className="text-[13px] text-brand-dark">
                {day(p.sale.date)} · Payment {p.sale.payment.toLowerCase()}
              </span>
              <span className="text-[13px] text-muted">Counted as calf sale income in Profit &amp; Loss.</span>
            </div>
          ) : null}

          {/* Keyed by stage so the confirm box starts closed again after each undo. */}
          {p.stage !== "pregnant" ? <UndoStep key={p.stage} cowId={cow.id} stage={p.stage} /> : null}
        </>
      )}
    </section>
  );
}

const UNDO: Record<Exclude<CalfStage, "pregnant">, { label: string; note: string }> = {
  born: { label: "Undo calf born", note: "She goes back to pregnant." },
  offered: { label: "Undo offer to seller", note: "The calf goes back to born, not yet offered." },
  sold: { label: "Undo calf sale", note: "The sale is removed and comes off calf sale income in Profit & Loss." },
};

/** Take the last calf step back, for one recorded by mistake. To change a sale, undo it and sell again. */
function UndoStep({ cowId, stage }: { cowId: string; stage: Exclude<CalfStage, "pregnant"> }) {
  const { label, note } = UNDO[stage];
  return (
    <details className="text-[13px]">
      <summary className="cursor-pointer text-muted hover:text-ink">{label}</summary>
      <form action={undoCalfStep} className="mt-2 flex flex-col items-start gap-2">
        <input type="hidden" name="cowId" value={cowId} />
        <span className="text-muted">{note}</span>
        <SubmitButton className="btn-danger btn-sm" pendingText="Undoing…">
          Yes, {label.charAt(0).toLowerCase()}
          {label.slice(1)}
        </SubmitButton>
      </form>
    </details>
  );
}

/** Who the calf goes to, in one line. */
function returnLine(cow: Cow): string {
  const p = currentPregnancy(cow)!;
  const buyer = p.stage === "sold" && p.sale ? p.sale.buyer : null;
  if (cow.source === "farm") return buyer ? `Born on our farm. Calf sold to ${end(buyer)}` : "Born on our farm, so the calf can go to any buyer.";
  if (!owesCalfToSeller(cow)) {
    if (buyer) return `Calf sold to ${end(buyer)}`;
    return cow.seller ? `No buy-back deal with ${cow.seller}. The calf can go to any buyer.` : "The calf can go to any buyer.";
  }
  if (buyer) {
    return buyer === cow.seller ? `Calf sold back to ${cow.seller}, who sold us ${end(cow.name)}` : `${cow.seller} did not take it. Sold to ${end(buyer)}`;
  }
  return p.stage === "pregnant"
    ? `When born, the calf goes to ${cow.seller}, who sold us ${end(cow.name)}`
    : `This calf goes to ${cow.seller}, who sold us ${end(cow.name)}`;
}

/** End a sentence on a name without doubling a full stop ("Mahesh P."). */
function end(name: string): string {
  return name.endsWith(".") ? name : `${name}.`;
}

function Steps({ stage, due, born, offered, sold }: { stage: CalfStage; due?: string; born?: string; offered?: string; sold?: string }) {
  const at = CALF_STAGES.indexOf(stage);
  const steps = [
    { label: "Pregnant", when: `Due ${due ?? "—"}`, done: at >= 1, current: at === 0 },
    { label: "Calf born", when: born ?? "Not yet", done: at >= 1, current: false },
    { label: "Offered to seller", when: offered ?? "Not yet", done: at >= 2 && !!offered, current: at === 1 },
    { label: "Sold", when: sold ?? "Not yet", done: at >= 3, current: at === 1 || at === 2 },
  ];
  return (
    <ol aria-label="Calf steps" className="grid grid-cols-4 gap-2">
      {steps.map((s, i) => (
        <li key={s.label} aria-current={s.current ? "step" : undefined} className="flex flex-col items-start gap-1">
          <span
            className={`flex size-[26px] items-center justify-center rounded-full text-xs font-bold ${
              s.done ? "bg-brand text-white" : s.current ? "border-2 border-brand bg-surface text-brand" : "border-2 border-field bg-surface text-[#6b7a6d]"
            }`}
          >
            {i + 1}
          </span>
          <span className={`text-[13px] ${s.done || s.current ? "font-semibold text-ink" : "text-muted"}`}>
            {s.label}
            {s.done ? <span className="sr-only"> (done)</span> : null}
          </span>
          <span className="text-xs text-muted">{s.when}</span>
        </li>
      ))}
    </ol>
  );
}

function FlowBox({ label, value, calf = false }: { label: string; value: string; calf?: boolean }) {
  return (
    <div
      className={`flex min-w-0 items-baseline justify-between gap-3 rounded-[10px] px-3 py-2.5 @md:flex-1 @md:basis-0 @md:flex-col @md:items-start @md:justify-start @md:gap-0.5 ${calf ? "bg-calf-bg" : "bg-subtle"}`}
    >
      <span className={`text-xs ${calf ? "text-calf-fg" : "text-muted"}`}>{label}</span>
      <span className="text-sm font-semibold">{value}</span>
    </div>
  );
}

function Arrow() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B7A6D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5 flex-none rotate-90 self-center @md:size-[18px] @md:rotate-0">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}
