import Link from "next/link";
import { deleteHealthRecord, deleteVaccination, removeCow, saveHealthRecord, saveVaccination, setCowPrice } from "@/app/actions/cows";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { DeleteSummary, Field, RowAction } from "@/components/ui";
import { cowPrice } from "@/lib/farm";
import { rupees } from "@/lib/format";
import type { Cow, HealthRecord, Vaccination } from "@/lib/types";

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
  const price = cowPrice(cow);
  return (
    <ActionForm action={setCowPrice} aria-label={`Price for ${cow.name}`} className="flex flex-col gap-2 rounded-xl border border-line p-4">
      <input type="hidden" name="cowId" value={cow.id} />
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor="cow-price" className="text-[15px] font-semibold">
          Price (₹)
        </label>
        <span className="text-[13px] text-muted">
          Current: <span className="font-semibold text-ink">{price != null ? rupees(price) : "Not set"}</span>
        </span>
      </div>
      <div className="flex gap-2.5">
        <input id="cow-price" name="price" type="number" min={0} step={500} placeholder="e.g. 65000" defaultValue={price ?? ""} className="input min-w-0 flex-1" />
        <SubmitButton className="btn-primary whitespace-nowrap">Save price</SubmitButton>
      </div>
      {cow.boughtPrice != null ? (
        <p className="text-[13px] text-muted">
          {cow.price == null
            ? `The ${rupees(cow.boughtPrice)} you paid for her. Change it when her value goes up or down.`
            : `You paid ${rupees(cow.boughtPrice)} for her.`}
        </p>
      ) : null}
    </ActionForm>
  );
}

/** Add a health record, or correct `record` when one is given. */
export function HealthRecordForm({ cow, today, closeHref, record }: { cow: Cow; today: string; closeHref: string; record?: HealthRecord }) {
  return (
    <SubForm title={record ? "Edit health record" : `Health record for ${cow.name}`} closeHref={closeHref}>
      <ActionForm action={saveHealthRecord} className="flex flex-col gap-3" aria-label={record ? "Edit health record" : "Add health record"}>
        <input type="hidden" name="cowId" value={cow.id} />
        {record ? <input type="hidden" name="recordId" value={record.id} /> : null}
        <Field label="Date" htmlFor="health-date">
          <input id="health-date" name="date" type="date" required max={today} defaultValue={record?.date ?? today} className="input" />
        </Field>
        <Field label="What happened" htmlFor="health-title">
          <input id="health-title" name="title" required maxLength={120} placeholder="e.g. Mastitis — under treatment" defaultValue={record?.title} className="input" />
        </Field>
        <Field label="Details (optional)" htmlFor="health-details">
          <textarea id="health-details" name="details" rows={2} maxLength={500} placeholder="Medicine, dose, vet’s name" defaultValue={record?.details} className="textarea" />
        </Field>
        <p className="text-[13px] text-muted">Change the cow’s health status with “Edit” if this starts or ends a treatment.</p>
        <SubmitButton>{record ? "Save changes" : "Save health record"}</SubmitButton>
      </ActionForm>
    </SubForm>
  );
}

/** Log a vaccination, or correct `record` when one is given. */
export function VaccinationForm({
  cow,
  today,
  vaccines,
  closeHref,
  record,
}: {
  cow: Cow;
  today: string;
  vaccines: string[];
  closeHref: string;
  record?: Vaccination;
}) {
  const options = [...new Set([...COMMON_VACCINES, ...vaccines])];
  return (
    <SubForm title={record ? "Edit vaccination" : `Log vaccination for ${cow.name}`} closeHref={closeHref}>
      <ActionForm action={saveVaccination} className="grid grid-cols-2 gap-3" aria-label={record ? "Edit vaccination" : "Log vaccination"}>
        <input type="hidden" name="cowId" value={cow.id} />
        {record ? <input type="hidden" name="recordId" value={record.id} /> : null}
        <Field label="Vaccine" htmlFor="vaccine-name" className="col-span-2">
          <input id="vaccine-name" name="vaccine" required maxLength={80} list="vaccine-options" defaultValue={record?.vaccine} className="input" />
          <datalist id="vaccine-options">
            {options.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </Field>
        <Field label="Date given" htmlFor="vaccine-date">
          <input id="vaccine-date" name="date" type="date" required max={today} defaultValue={record?.date ?? today} className="input" />
        </Field>
        <Field label="Next due (optional)" htmlFor="vaccine-next">
          <input id="vaccine-next" name="nextDue" type="date" min={record ? undefined : today} defaultValue={record?.nextDue} className="input" />
        </Field>
        <div className="col-span-2">
          <SubmitButton>{record ? "Save changes" : "Save vaccination"}</SubmitButton>
        </div>
      </ActionForm>
    </SubForm>
  );
}

/** Edit and Delete for one health record or vaccination on the cow page. */
export function RecordActions({ kind, id, name, editHref }: { kind: "health" | "vaccine"; id: string; name: string; editHref: string }) {
  return (
    <div className="flex flex-wrap items-start justify-end gap-2">
      <RowAction kind="edit" href={editHref} label={`Edit ${name}`} />
      <details className="text-[13px]">
        <DeleteSummary label={`Delete ${name}`} />
        <form action={kind === "health" ? deleteHealthRecord : deleteVaccination} className="mt-2 flex w-52 flex-col items-end gap-2 text-left">
          <input type="hidden" name="recordId" value={id} />
          <span className="text-muted">Delete {name}?</span>
          <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
            Yes, delete it
          </SubmitButton>
        </form>
      </details>
    </div>
  );
}

export function DeleteCow({ cow }: { cow: Cow }) {
  return (
    <details className="text-sm">
      <DeleteSummary label={`Delete ${cow.name}`} />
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
