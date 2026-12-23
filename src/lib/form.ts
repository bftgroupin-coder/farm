import { isISODate } from "./dates";

/** Small helpers for reading and validating FormData in server actions. */

export class FormError extends Error {}

export function text(fd: FormData, key: string, { required = false, max = 200 } = {}): string {
  const v = String(fd.get(key) ?? "").trim();
  if (required && !v) throw new FormError(`Please fill in ${label(key)}.`);
  if (v.length > max) throw new FormError(`${cap(label(key))} is too long (max ${max} characters).`);
  return v;
}

export function optionalText(fd: FormData, key: string, max = 500): string | undefined {
  return text(fd, key, { max }) || undefined;
}

/** `name` is how messages call the field, when its key reads badly (e.g. "SNF" for `snf`). */
export function num(fd: FormData, key: string, { required = false, min = 0, max = 1e9, name = label(key) } = {}): number | undefined {
  const raw = String(fd.get(key) ?? "").trim();
  if (!raw) {
    if (required) throw new FormError(`Please enter ${name}.`);
    return undefined;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) throw new FormError(`${cap(name)} must be a number between ${min} and ${max}.`);
  return n;
}

export function date(fd: FormData, key: string, { required = false } = {}): string | undefined {
  const v = String(fd.get(key) ?? "").trim();
  if (!v) {
    if (required) throw new FormError(`Please pick ${label(key)}.`);
    return undefined;
  }
  if (!isISODate(v)) throw new FormError(`${cap(label(key))} is not a valid date.`);
  return v;
}

export function oneOf<T extends string>(fd: FormData, key: string, options: readonly T[]): T {
  const v = String(fd.get(key) ?? "");
  if (!(options as readonly string[]).includes(v)) throw new FormError(`Please choose a valid ${label(key)}.`);
  return v as T;
}

function label(key: string) {
  return key.replace(/([A-Z])/g, " $1").toLowerCase();
}
function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
