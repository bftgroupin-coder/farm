import Link from "next/link";
import { addCow, addHealthRecord, addVaccination, removeCow, setCowPrice, updateCow } from "@/app/actions/cows";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, Field } from "@/components/ui";
import { rupees } from "@/lib/format";
import { HEALTH_STATUSES, LACTATION_STATES, type Cow } from "@/lib/types";

/** Forms on the Cows page. Each posts to a server action in app/actions/cows.ts. */

const COMMON_VACCINES = [
  "FMD (Foot & Mouth)",
  "HS (Haemorrhagic Septicaemia)",
  "BQ (Black Quarter)",
  "Brucellosis",
  "LSD (Lumpy Skin Disease)",
  "Theileriosis",
  "Anthrax",
];

export function PriceForm({ cow }: { cow: Cow }) {
  return (
    <ActionForm action={setCowPrice} aria-label={`Price for ${cow.name}`} className="flex flex-col gap-2 rounded-xl border border-line p-4">
      <input type="hidden" name="cowId" value={cow.id} />
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor="cow-price" className="text-[15px] font-semibold">
          Price (₹)
        </label>
        <span className="text-[13px] text-muted">
          Current: <span className="font-semibold text-ink">{cow.price != null ? rupees(cow.price) : "Not set"}</span>
        </span>
      </div>
      <div className="flex gap-2.5">
        <input id="cow-price" name="price" type="number" min={0} step={500} placeholder="e.g. 65000" defaultValue={cow.price ?? ""} className="input min-w-0 flex-1" />
        <SubmitButton className="btn-primary whitespace-nowrap">Save price</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function AddCowForm({ closeHref, sheds, today }: { closeHref?: string; sheds: string[]; today: string }) {
  return (
    <Card className="flex flex-col gap-4 p-5 sm:p-6" aria-label="Add cow">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Add cow</h2>
        {closeHref ? (
          <Link href={closeHref} scroll={false} className="btn-secondary btn-sm">
            Close
          </Link>
        ) : null}
      </div>
      <ActionForm action={addCow} className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Field label="Tag number" htmlFor="new-tag">
          <input id="new-tag" name="tag" required maxLength={20} placeholder="e.g. C-040" className="input" />
        </Field>
        <Field label="Name" htmlFor="new-name">
          <input id="new-name" name="name" required maxLength={60} className="input" />
        </Field>
        <Field label="Breed" htmlFor="new-breed">
          <input id="new-breed" name="breed" maxLength={60} placeholder="e.g. Gir, Jersey, HF Cross" className="input" />
        </Field>
        <Field label="Date of birth" htmlFor="new-birth">
          <input id="new-birth" name="birthDate" type="date" max={today} className="input" />
        </Field>
        <ShedField id="new-shed" sheds={sheds} />
        <Field label="Health" htmlFor="new-health">
          <select id="new-health" name="health" defaultValue="Healthy" className="input">
            {HEALTH_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Milking status" htmlFor="new-lactation">
          <select id="new-lactation" name="lactation" defaultValue="Milking" className="input">
            {LACTATION_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Avg milk / day (L)" htmlFor="new-milk">
          <input id="new-milk" name="avgMilk" type="number" min={0} max={100} step={0.1} className="input" />
        </Field>
        <Field label="Last calving" htmlFor="new-calving">
          <input id="new-calving" name="lastCalving" type="date" max={today} className="input" />
        </Field>
        <Field label="Price (₹)" htmlFor="new-price">
          <input id="new-price" name="price" type="number" min={0} step={500} className="input" />
        </Field>
        <Field label="Notes" htmlFor="new-notes" className="col-span-full">
          <textarea id="new-notes" name="notes" rows={2} maxLength={500} className="textarea" />
        </Field>
        <div className="col-span-full">
          <SubmitButton>Add cow</SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}

export function EditCowForm({ cow, sheds, today, closeHref }: { cow: Cow; sheds: string[]; today: string; closeHref: string }) {
  return (
    <SubForm title={`Edit ${cow.name}`} closeHref={closeHref}>
      <ActionForm action={updateCow} className="grid grid-cols-2 gap-3">
        <input type="hidden" name="cowId" value={cow.id} />
        <Field label="Health" htmlFor="edit-health">
          <select id="edit-health" name="health" defaultValue={cow.health} className="input">
            {HEALTH_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Milking status" htmlFor="edit-lactation">
          <select id="edit-lactation" name="lactation" defaultValue={cow.lactation} className="input">
            {LACTATION_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <ShedField id="edit-shed" sheds={sheds} defaultValue={cow.shed === "—" ? "" : cow.shed} />
        <Field label="Avg milk / day (L)" htmlFor="edit-milk">
          <input id="edit-milk" name="avgMilk" type="number" min={0} max={100} step={0.1} defaultValue={cow.avgMilk ?? ""} className="input" />
        </Field>
        <Field label="Last calving" htmlFor="edit-calving" className="col-span-2">
          <input id="edit-calving" name="lastCalving" type="date" max={today} defaultValue={cow.lastCalving ?? ""} className="input" />
        </Field>
        <Field label="Notes" htmlFor="edit-notes" className="col-span-2">
          <textarea id="edit-notes" name="notes" rows={2} maxLength={500} defaultValue={cow.notes ?? ""} className="textarea" />
        </Field>
        <div className="col-span-2">
          <SubmitButton>Save details</SubmitButton>
        </div>
      </ActionForm>
    </SubForm>
  );
}

export function HealthRecordForm({ cow, today, closeHref }: { cow: Cow; today: string; closeHref: string }) {
  return (
    <SubForm title={`Health record for ${cow.name}`} closeHref={closeHref}>
      <ActionForm action={addHealthRecord} className="flex flex-col gap-3">
        <input type="hidden" name="cowId" value={cow.id} />
        <Field label="Date" htmlFor="health-date">
          <input id="health-date" name="date" type="date" required max={today} defaultValue={today} className="input" />
        </Field>
        <Field label="What happened" htmlFor="health-title">
          <input id="health-title" name="title" required maxLength={120} placeholder="e.g. Mastitis — under treatment" className="input" />
        </Field>
        <Field label="Details (optional)" htmlFor="health-details">
          <textarea id="health-details" name="details" rows={2} maxLength={500} placeholder="Medicine, dose, vet’s name" className="textarea" />
        </Field>
        <p className="text-[13px] text-muted">Change the cow’s health status with “Edit details” if this starts or ends a treatment.</p>
        <SubmitButton>Save health record</SubmitButton>
      </ActionForm>
    </SubForm>
  );
}

export function VaccinationForm({ cow, today, vaccines, closeHref }: { cow: Cow; today: string; vaccines: string[]; closeHref: string }) {
  const options = [...new Set([...COMMON_VACCINES, ...vaccines])];
  return (
    <SubForm title={`Log vaccination for ${cow.name}`} closeHref={closeHref}>
      <ActionForm action={addVaccination} className="grid grid-cols-2 gap-3">
        <input type="hidden" name="cowId" value={cow.id} />
        <Field label="Vaccine" htmlFor="vaccine-name" className="col-span-2">
          <input id="vaccine-name" name="vaccine" required maxLength={80} list="vaccine-options" className="input" />
          <datalist id="vaccine-options">
            {options.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </Field>
        <Field label="Date given" htmlFor="vaccine-date">
          <input id="vaccine-date" name="date" type="date" required max={today} defaultValue={today} className="input" />
        </Field>
        <Field label="Next due (optional)" htmlFor="vaccine-next">
          <input id="vaccine-next" name="nextDue" type="date" min={today} className="input" />
        </Field>
        <div className="col-span-2">
          <SubmitButton>Save vaccination</SubmitButton>
        </div>
      </ActionForm>
    </SubForm>
  );
}

export function DeleteCow({ cow }: { cow: Cow }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted hover:text-ink">Delete this cow</summary>
      <form action={removeCow} className="mt-3 flex flex-col gap-2 rounded-xl border border-line p-4">
        <input type="hidden" name="cowId" value={cow.id} />
        <p className="text-[13px] text-muted">
          Delete {cow.name} ({cow.tag}) with all her health records and vaccinations? Only for a cow entered by mistake or no longer on the farm.
        </p>
        <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
          Yes, delete {cow.name}
        </SubmitButton>
      </form>
    </details>
  );
}

function ShedField({ id, sheds, defaultValue }: { id: string; sheds: string[]; defaultValue?: string }) {
  return (
    <Field label="Shed" htmlFor={id}>
      <input id={id} name="shed" maxLength={40} list={`${id}-options`} defaultValue={defaultValue} placeholder="e.g. Shed A" className="input" />
      <datalist id={`${id}-options`}>
        {sheds.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </Field>
  );
}

function SubForm({ title, closeHref, children }: { title: string; closeHref: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-subtle p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        <Link href={closeHref} scroll={false} className="text-[13px]">
          Close
        </Link>
      </div>
      {children}
    </div>
  );
}
