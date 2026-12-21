import { ChevronDownIcon } from "./ui";

/** How many tags show before the rest fold into the "+N more" dropdown. */
const SHOWN = 2;

/** Goat tags as small chips. Past two, the rest open from a "+N more" dropdown, so a batch of any size fits. */
export function GoatTags({
  label,
  tags,
  tone,
  empty,
  all = false,
}: {
  label: string;
  tags: string[];
  tone: string;
  empty: string;
  /** Show every tag, with no dropdown (a dose’s own page). */
  all?: boolean;
}) {
  if (!tags.length) return <span className="text-muted">{empty}</span>;
  const chip = (t: string) => (
    <li key={t} className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>
      {t}
    </li>
  );
  if (all) {
    return (
      <ul aria-label={label} className="flex flex-wrap gap-1.5">
        {tags.map(chip)}
      </ul>
    );
  }
  const rest = tags.slice(SHOWN);
  return (
    <div className="flex min-w-[190px] max-w-[340px] flex-col gap-1.5">
      <ul aria-label={label} className="flex flex-wrap gap-1">
        {tags.slice(0, SHOWN).map(chip)}
      </ul>
      {rest.length ? (
        <details className="group text-xs">
          <summary className="inline-flex w-fit cursor-pointer list-none items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 font-semibold text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">+{rest.length} more</span>
            <span className="hidden group-open:inline">Hide</span>
            <span className="transition-transform group-open:rotate-180">
              <ChevronDownIcon />
            </span>
          </summary>
          <div className="mt-1.5 rounded-lg border border-line bg-surface p-2 shadow-sm">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
              All {tags.length} goats
            </p>
            <ul aria-label={`${label}, all`} className="flex max-h-48 flex-wrap gap-1 overflow-y-auto">
              {tags.map(chip)}
            </ul>
          </div>
        </details>
      ) : null}
    </div>
  );
}
