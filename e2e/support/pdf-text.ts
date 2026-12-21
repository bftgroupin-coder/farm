import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

/**
 * The text of a PDF, one string per printed line (cells joined by " | "),
 * page after page. Lets the tests check what a report says.
 */
export async function pdfLines(bytes: Buffer): Promise<string[]> {
  const doc = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5]);
      const row = rows.get(y) ?? [];
      row.push({ x: item.transform[4], s: item.str });
      rows.set(y, row);
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      out.push(rows.get(y)!.sort((a, b) => a.x - b.x).map((c) => c.s).join(" | "));
    }
  }
  await doc.cleanup();
  return out;
}

/** The PDF's title, as set in its document properties. */
export async function pdfTitle(bytes: Buffer): Promise<string | undefined> {
  const doc = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const meta = await doc.getMetadata();
  await doc.cleanup();
  return (meta.info as { Title?: string }).Title;
}
