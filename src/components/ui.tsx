import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { DisplayStatus } from "@/lib/farm";
import { ShallowLink } from "./shallow-link";

const ICON = { "aria-hidden": true, width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function EyeIcon() {
  return (
    <svg {...ICON}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function PencilIcon() {
  return (
    <svg {...ICON}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg {...ICON}>
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg {...ICON}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function ChevronDownIcon() {
  return (
    <svg {...ICON} width={13} height={13}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** A square icon-only button (View, Edit, Delete). Give it aria-label and title: the word is the tooltip. */
export const ICON_BUTTON = "btn-secondary btn-sm w-11 shrink-0 px-0 lg:w-9";

/**
 * The Delete button that opens a `<details>` confirm step: a red trash icon,
 * with `label` as its tooltip and accessible name. Put it first inside the
 * `<details>`, with the confirm form after it.
 */
export function DeleteSummary({ label = "Delete" }: { label?: string }) {
  return (
    <summary
      aria-label={label}
      title={label}
      className={`${ICON_BUTTON} cursor-pointer list-none text-bad-fg hover:bg-bad-bg hover:text-bad-fg [&::-webkit-details-marker]:hidden`}
    >
      <TrashIcon />
    </summary>
  );
}

/** A row's View / Edit button: the icon alone, with `label` naming the record for its tooltip and screen readers. */
export function RowAction({
  kind,
  href,
  label,
  scroll = false,
  shallow = false,
}: {
  kind: "view" | "edit";
  href: string;
  label: string;
  scroll?: boolean;
  /** Stay on this screen and only change the URL (the screen draws from its query cache). */
  shallow?: boolean;
}) {
  const className = `${ICON_BUTTON} text-brand no-underline`;
  const content = kind === "view" ? <EyeIcon /> : <PencilIcon />;
  return shallow ? (
    <ShallowLink href={href} aria-label={label} title={label} className={className}>
      {content}
    </ShallowLink>
  ) : (
    <Link href={href} scroll={scroll} aria-label={label} title={label} className={className}>
      {content}
    </Link>
  );
}

/** View and Edit side by side, for a table's Actions cell. */
export function RowActions({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-end gap-2">{children}</div>;
}

export function PageHeader({ eyebrow, title, actions }: { eyebrow?: ReactNode; title: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        {eyebrow ? <span className="text-sm text-muted">{eyebrow}</span> : null}
        <h1 className="text-3xl font-semibold sm:text-[34px]">{title}</h1>
      </div>
      {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
    </header>
  );
}

export function Card({ children, className = "", as: Tag = "section", ...rest }: { children: ReactNode; className?: string; as?: "section" | "div" | "aside"; "aria-label"?: string }) {
  return (
    <Tag className={`card ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-xl font-semibold">{children}</h2>
      {action ? <div className="text-sm">{action}</div> : null}
    </div>
  );
}

const KPI_TONES = { warn: "text-warn-fg", bad: "text-bad-fg", profit: "text-ok-fg", loss: "text-loss" } as const;

export function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: ReactNode; tone?: keyof typeof KPI_TONES }) {
  return (
    <div className="card @container flex min-w-0 flex-col gap-2 p-4 sm:p-5">
      <span className="text-sm font-medium text-muted">{label}</span>
      <span
        style={{ "--chars": value.length } as CSSProperties}
        className={`kpi-value font-display font-semibold tabular-nums [overflow-wrap:anywhere] ${tone ? KPI_TONES[tone] : ""}`}
      >
        {value}
      </span>
      {sub ? <span className="text-[13px] text-muted">{sub}</span> : null}
    </div>
  );
}

const PILL_TONES = {
  ok: "bg-ok-bg text-ok-fg",
  warn: "bg-warn-bg text-warn-fg",
  info: "bg-info-bg text-info-fg",
  bad: "bg-bad-bg text-bad-fg",
  neutral: "bg-neutral-bg text-neutral-fg",
  violet: "bg-violet-bg text-violet-fg",
} as const;

export type PillTone = keyof typeof PILL_TONES;

export function Pill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${PILL_TONES[tone]}`}>{children}</span>;
}

const STATUS_TONE: Record<DisplayStatus, PillTone> = {
  Healthy: "ok",
  Sick: "bad",
  "Under treatment": "warn",
  "Vaccine due": "info",
  Dry: "neutral",
  Heifer: "neutral",
};

export function StatusPill({ status }: { status: DisplayStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{status}</Pill>;
}

export function Field({ label, htmlFor, children, className = "" }: { label: string; htmlFor: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-subtle px-4 py-6 text-center text-sm text-muted">{children}</p>;
}

export function Avatar({ text, dark = false }: { text: string; dark?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${dark ? "bg-forest-line text-white" : "bg-ok-bg text-ok-fg"}`}
    >
      {text}
    </span>
  );
}

export function FarmMark() {
  return (
    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-leaf">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1E3A24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 21h18" />
        <path d="M5 21V10l7-6 7 6v11" />
        <path d="M9 21v-6h6v6" />
      </svg>
    </span>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl bg-line-soft ${className}`} />;
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-16 w-64" />
      <div className="stat-grid">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}
