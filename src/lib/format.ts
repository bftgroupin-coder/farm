export function rupees(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

/** Rupees with a real minus sign for losses: −₹1,250. */
export function signedRupees(n: number): string {
  return (Math.round(n) < 0 ? "−" : "") + rupees(Math.abs(n));
}

export function litres(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return `${rounded.toLocaleString("en-IN")} L`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
