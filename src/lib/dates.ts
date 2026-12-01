// All dates are stored as "YYYY-MM-DD" strings in the farm's timezone.

function timeZone() {
  return process.env.FARM_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function nowTime(now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timeZone(),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromISO: string, toISO: string): number {
  const a = Date.parse(`${fromISO}T00:00:00Z`);
  const b = Date.parse(`${toISO}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export function isISODate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
}

export function formatLongDate(iso: string) {
  return formatDate(iso, { weekday: "long", day: "numeric", month: "long" });
}

export function weekdayShort(iso: string) {
  return formatDate(iso, { weekday: "short" });
}

export function ageFrom(birthISO: string | undefined, todayIso: string): string {
  if (!birthISO) return "—";
  const months = Math.floor(daysBetween(birthISO, todayIso) / 30.44);
  if (months < 0) return "—";
  if (months < 24) return `${months} mo`;
  return `${Math.floor(months / 12)} yrs`;
}

export function monthOf(iso: string) {
  return iso.slice(0, 7);
}

export function formatMonth(ym: string) {
  return new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
