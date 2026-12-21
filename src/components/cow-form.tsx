"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { addCow, updateCow } from "@/app/actions/cows";
import { addDays } from "@/lib/dates";
import { GESTATION_DAYS, HEALTH_STATUSES, LACTATION_STATES, type Cow, type CowSource } from "@/lib/types";

const BREEDS = ["Gir", "Jersey", "HF Cross", "Sahiwal", "Red Sindhi"];

/**
 * Add a cow, or edit the selected one, in the side panel: her details, where
 * she came from, and whether she is pregnant. Submits without React's
 * automatic form reset so a server-side error (a used tag, say) keeps what
 * was typed.
 */
export function CowForm({
  cow,
  sheds,
  today,
  closeHref,
  startPregnant = false,
  asPage = false,
}: {
  /** The cow to edit; leave out to add one. */
  cow?: Cow;
  sheds: string[];
  today: string;
  /** Where Cancel goes, and where a saved edit returns to. */
  closeHref?: string;
  /** Open with "Yes, pregnant" picked (from "Record pregnancy"). */
  startPregnant?: boolean;
  /** The form is the whole page: its title is the page heading. */
  asPage?: boolean;
}) {
  const isAdd = !cow;
  const [state, formAction, pending] = useActionState(isAdd ? addCow : updateCow, {});

  const current = cow?.pregnancies?.at(-1);
  const locked = current?.stage === "born" || current?.stage === "offered";
  const [source, setSource] = useState<CowSource>(cow?.source ?? "bought");
  const [seller, setSeller] = useState(cow?.seller ?? "");
  const [sellBack, setSellBack] = useState(cow?.sellBack !== false);
  const [pregnant, setPregnant] = useState(startPregnant || current?.stage === "pregnant");
  const [inseminated, setInseminated] = useState(current?.stage === "pregnant" ? (current.inseminated ?? "") : "");
  const [due, setDue] = useState(current?.stage === "pregnant" ? current.due : "");
  const bought = source === "bought";

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  const id = (name: string) => `cow-form-${name}`;
  const Title = asPage ? "h1" : "h2";

  return (
    <form onSubmit={submit} aria-label={isAdd ? "Add cow" : `Edit ${cow.name}`} className="flex flex-col gap-[22px]">
      {cow ? <input type="hidden" name="cowId" value={cow.id} /> : null}
      {closeHref ? <input type="hidden" name="returnTo" value={closeHref} /> : null}

      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{isAdd ? "New cow" : `${cow.tag} · ${cow.breed}`}</span>
          <Title className={asPage ? "text-3xl font-semibold sm:text-[34px]" : "text-[26px] font-semibold"}>{isAdd ? "Add cow" : `Edit ${cow.name}`}</Title>
        </div>
        {closeHref ? (
          <Link href={closeHref} className="btn-secondary btn-sm">
            Cancel
          </Link>
        ) : null}
      </div>

      <section aria-labelledby={id("details")} className="flex flex-col gap-3">
        <h3 id={id("details")} className="text-[15px] font-semibold">
          Cow details
        </h3>
        <div className="grid grid-cols-2 gap-3">
          {isAdd ? (
            <Input label="Tag number" name="tag" required maxLength={20} placeholder="e.g. C-040" wide />
          ) : null}
          <Input label="Name" name="name" required maxLength={60} placeholder="e.g. Lakshmi" defaultValue={cow?.name} />
          <Input label="Breed" name="breed" maxLength={60} list={id("breeds")} defaultValue={cow?.breed === "Unknown" ? "" : cow?.breed}>
            <datalist id={id("breeds")}>
              {BREEDS.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </Input>
          <Input label="Date of birth" name="birthDate" type="date" max={today} defaultValue={cow?.birthDate} />
          <Input label="Shed" name="shed" maxLength={40} list={id("sheds")} placeholder="e.g. Shed A" defaultValue={cow?.shed === "—" ? "" : cow?.shed}>
            <datalist id={id("sheds")}>
              {sheds.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Input>
          <Select label="Health status" name="health" options={HEALTH_STATUSES} defaultValue={cow?.health ?? "Healthy"} />
          <Select label="Milking status" name="lactation" options={LACTATION_STATES} defaultValue={cow?.lactation ?? "Milking"} />
          <Input label="Avg milk / day (L)" name="avgMilk" type="number" min={0} max={100} step={0.1} defaultValue={cow?.avgMilk} />
          <Input label="Last calving" name="lastCalving" type="date" max={today} defaultValue={cow?.lastCalving} />
          <div className="col-span-2 flex flex-col gap-1.5">
            <label htmlFor={id("notes")} className="label">
              Notes
            </label>
            <textarea id={id("notes")} name="notes" rows={2} maxLength={500} defaultValue={cow?.notes} className="textarea" />
          </div>
        </div>
      </section>

      <section aria-labelledby={id("origin")} className="flex flex-col gap-3">
        <h3 id={id("origin")} className="text-[15px] font-semibold">
          Where did she come from?
        </h3>
        <Choice
          name="source"
          labelledBy={id("origin")}
          value={source}
          onChange={(v) => setSource(v as CowSource)}
          options={[
            ["bought", "Bought from a seller"],
            ["farm", "Born on our farm"],
          ]}
        />
        {bought ? (
          <div className="grid grid-cols-2 gap-3">
            <Input label="Bought from (seller)" name="seller" required maxLength={80} placeholder="Seller name" value={seller} onChange={setSeller} />
            <Input label="Seller phone" name="sellerPhone" type="tel" maxLength={20} placeholder="Phone number" defaultValue={cow?.sellerPhone} />
            <Input label="Bought on" name="boughtOn" type="date" max={today} defaultValue={cow?.boughtOn} />
            <Input label="Price paid (₹)" name="pricePaid" type="number" min={0} placeholder="e.g. 58000" defaultValue={cow?.boughtPrice} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby={id("preg")} className="flex flex-col gap-3 rounded-xl border border-line bg-[#fbfcf9] p-4">
        <h3 id={id("preg")} className="text-[15px] font-semibold">
          Pregnancy
        </h3>
        {locked ? (
          <p className="text-[13px] text-muted">
            {cow!.name}&rsquo;s calf is not sold yet. Finish the calf sale first, then record her next pregnancy.
          </p>
        ) : (
          <>
            <span id={id("preg-q")} className="label">
              Is she pregnant?
            </span>
            <Choice
              name="pregnant"
              labelledBy={id("preg-q")}
              value={pregnant ? "yes" : "no"}
              onChange={(v) => setPregnant(v === "yes")}
              options={[
                ["yes", "Yes, pregnant"],
                ["no", "No"],
              ]}
            />
            {pregnant ? (
              <>
                {/* One column: this boxed section is too narrow for two date pickers side by side. */}
                <div className="grid grid-cols-1 gap-3">
                  <Input
                    label="Insemination date"
                    name="inseminationDate"
                    type="date"
                    max={today}
                    value={inseminated}
                    onChange={(v) => {
                      setInseminated(v);
                      if (v) setDue(addDays(v, GESTATION_DAYS));
                    }}
                  />
                  <Input label="Expected calving" name="expectedCalving" type="date" required min={inseminated || undefined} value={due} onChange={setDue} />
                </div>
                <p className="text-xs text-muted">
                  Enter the insemination date and the calving date fills in by itself (about 9 months 10 days later). You can change it.
                </p>
                {bought ? (
                  <div className="flex flex-col gap-2.5 border-t border-line pt-3">
                    <span id={id("sellback-q")} className="label">
                      Sell the calf back to {seller.trim() || "the seller"}?
                    </span>
                    <Choice
                      name="sellBack"
                      labelledBy={id("sellback-q")}
                      value={sellBack ? "yes" : "no"}
                      onChange={(v) => setSellBack(v === "yes")}
                      options={[
                        ["yes", "Yes"],
                        ["no", "No"],
                      ]}
                    />
                    {sellBack ? (
                      <Input
                        label="Agreed calf price (₹)"
                        name="agreedCalfPrice"
                        type="number"
                        min={0}
                        placeholder="e.g. 12000 (optional)"
                        defaultValue={cow?.agreedCalfPrice}
                      />
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        )}
        {/* Keep the seller deal when the pregnancy question isn't showing it. */}
        {bought && (locked || !pregnant) ? (
          <>
            <input type="hidden" name="sellBack" value={sellBack ? "yes" : "no"} />
            {sellBack && cow?.agreedCalfPrice != null ? <input type="hidden" name="agreedCalfPrice" value={cow.agreedCalfPrice} /> : null}
          </>
        ) : null}
      </section>

      <p aria-live="polite" className="text-sm empty:hidden">
        {state.error ? <span className="block rounded-lg bg-bad-bg px-3 py-2 font-semibold text-bad-fg">{state.error}</span> : null}
      </p>

      <div className="flex flex-wrap gap-2.5">
        <button type="submit" disabled={pending} className="btn-primary flex-[2_1_180px]">
          {pending ? "Saving…" : isAdd ? "Save cow" : "Save changes"}
        </button>
        {closeHref ? (
          <Link href={closeHref} className="btn-secondary flex-[1_1_120px]">
            Cancel
          </Link>
        ) : null}
      </div>
    </form>
  );
}

/** Two or more big buttons that act as one radio group (the canvas' segmented choice). */
function Choice({
  name,
  labelledBy,
  value,
  onChange,
  options,
}: {
  name: string;
  labelledBy: string;
  value: string;
  onChange: (value: string) => void;
  options: [value: string, label: string][];
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex gap-2">
      {options.map(([v, label]) => (
        <label
          key={v}
          className="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-[10px] border border-field bg-surface px-3.5 text-center text-sm font-semibold has-checked:border-2 has-checked:border-brand has-checked:bg-[#eef6ec] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
        >
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
          {label}
        </label>
      ))}
    </div>
  );
}

type InputProps = {
  label: string;
  name: string;
  type?: string;
  /** Span both columns of the form grid. */
  wide?: boolean;
  defaultValue?: string | number;
  value?: string;
  onChange?: (value: string) => void;
  children?: ReactNode;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "required" | "maxLength" | "placeholder" | "min" | "max" | "step" | "list">;

function Input({ label, name, type = "text", wide, defaultValue, value, onChange, children, ...rest }: InputProps) {
  const id = `cow-form-${name}`;
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${wide ? "col-span-2" : ""}`}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        className="input"
        {...(onChange ? { value: value ?? "", onChange: (e) => onChange(e.target.value) } : { defaultValue: defaultValue ?? "" })}
        {...rest}
      />
      {children}
    </div>
  );
}

function Select({ label, name, options, defaultValue }: { label: string; name: string; options: readonly string[]; defaultValue: string }) {
  const id = `cow-form-${name}`;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <select id={id} name={name} defaultValue={defaultValue} className="input">
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </div>
  );
}
