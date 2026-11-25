// Goat tag helpers shared by the entry forms (client) and the server actions.

export const MAX_GOAT_ROWS = 200;

/** "g 001 " → "G001" */
export function normalizeTag(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** The tag after this one: G009 → G010, A-99 → A-100. Tags without a number get "-2". */
export function incrementTag(tag: string): string {
  const m = /^(.*?)(\d+)$/.exec(tag);
  if (!m) return tag ? `${tag}-2` : "G001";
  const [, prefix, digits] = m;
  return prefix + String(Number(digits) + 1).padStart(digits!.length, "0");
}

/** Suggest the next free tag, following the numbering already in use (default G001). */
export function nextTag(tags: string[]): string {
  let best: { prefix: string; n: number; width: number } | undefined;
  for (const t of tags) {
    const m = /^(.*?)(\d+)$/.exec(t);
    if (!m) continue;
    const n = Number(m[2]);
    if (!best || n > best.n) best = { prefix: m[1]!, n, width: m[2]!.length };
  }
  if (!best) return "G001";
  return best.prefix + String(best.n + 1).padStart(best.width, "0");
}

/**
 * Split pasted spreadsheet / WhatsApp text into rows of cells.
 * Accepts tabs, commas or runs of spaces between cells and drops "kg" / "₹".
 */
export function parsePastedRows(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/(\d),(?=\d)/g, "$1") // 2,500 and 1,20,000 → plain numbers
        .replace(/₹|\brs\.?|(?<=\d|\s|^)kgs?\b/gi, " ")
        .split(/[\t,;|]|\s+/)
        .filter(Boolean),
    )
    .filter((cells) => cells.length > 0);
}
