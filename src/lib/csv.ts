/**
 * Build a CSV that opens cleanly in Excel and Google Sheets. Numbers stay
 * numbers; text is quoted when needed, and text starting with = + - @ gets a
 * leading ' so a spreadsheet shows it instead of running it as a formula
 * (descriptions are typed by users).
 */
export function csv(rows: (string | number)[][]): string {
  // The BOM makes Excel read the file as UTF-8 (₹, ·, em dashes).
  return "﻿" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

function cell(v: string | number): string {
  if (typeof v === "number") return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
