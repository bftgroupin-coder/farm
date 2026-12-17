import type { ReactNode } from "react";
import type { DisplayStatus } from "@/lib/farm";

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

export function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "warn" | "bad" }) {
  return (
    <div className="card flex min-w-0 flex-col gap-2 p-4 sm:p-5">
      <span className="text-sm font-medium text-muted">{label}</span>
      <span className={`font-display text-2xl font-semibold [overflow-wrap:anywhere] sm:text-3xl ${tone === "warn" ? "text-warn-fg" : tone === "bad" ? "text-bad-fg" : ""}`}>{value}</span>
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
