export function rupees(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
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
