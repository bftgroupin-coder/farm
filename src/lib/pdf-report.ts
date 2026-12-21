import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDate, todayISO } from "./dates";

/** One cell: text, or a number shown right-aligned. */
export type Cell = string | number;

export interface Column {
  label: string;
  /** Share of the table width (relative to the other columns). */
  width: number;
  /** Numbers are right-aligned; "money" also gets ₹ and Indian grouping. */
  kind?: "text" | "number" | "money";
}

export interface Table {
  heading?: string;
  columns: Column[];
  rows: Cell[][];
  /** Shown bold under the rows. */
  total?: Cell[];
  /** Shown instead of rows when there are none. */
  empty?: string;
}

export interface Report {
  title: string;
  /** Shown under the title, e.g. the month. */
  subtitle: string;
  /** Short figures shown in a row under the title. */
  summary?: { label: string; value: string }[];
  tables: Table[];
  notes?: string[];
  /** Wide tables get a sideways page. */
  landscape?: boolean;
}

const COLOR = {
  ink: rgb(0.106, 0.169, 0.118),
  muted: rgb(0.294, 0.353, 0.302),
  brand: rgb(0.184, 0.42, 0.227),
  line: rgb(0.882, 0.898, 0.859),
  head: rgb(0.933, 0.941, 0.918),
  zebra: rgb(0.969, 0.973, 0.957),
};
const MARGIN = 40;
const ROW_H = 20;
const SIZE = 9;
/** Space between wrapped lines in one cell. */
const LINE = 12;
/** Longer text is cut with "…" after this many lines. */
const MAX_LINES = 3;

let fontBytes: Promise<[Buffer, Buffer]> | null = null;
function loadFonts() {
  const dir = path.join(process.cwd(), "src/lib/fonts");
  fontBytes ??= Promise.all([readFile(path.join(dir, "NotoSans-Regular.ttf")), readFile(path.join(dir, "NotoSans-Bold.ttf"))]);
  return fontBytes;
}

export function money(n: number): string {
  const r = Math.round(n * 100) / 100;
  return (r < 0 ? "−₹" : "₹") + Math.abs(r).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function cellText(c: Cell, kind: Column["kind"]): string {
  if (typeof c === "number") return kind === "money" ? money(c) : (Math.round(c * 100) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return c;
}

/** Cut text with "…" so it fits the width. */
function fit(text: string, font: PDFFont, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let s = text;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}…`, size) > width) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Break text into lines that fit the width; at most MAX_LINES. */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  const out = lines.slice(0, MAX_LINES).map((l) => fit(l, font, size, width));
  if (lines.length > MAX_LINES) out[MAX_LINES - 1] = fit(`${out[MAX_LINES - 1]} ${lines.slice(MAX_LINES).join(" ")}`, font, size, width);
  return out.length ? out : [""];
}

/** A tidy, printable A4 PDF of the report, ready to download or share. */
export async function renderReport(r: Report, farmName: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regBytes, boldBytes] = await loadFonts();
  const reg = await doc.embedFont(regBytes, { subset: true });
  const bold = await doc.embedFont(boldBytes, { subset: true });
  doc.setTitle(`${r.title} · ${r.subtitle}`);
  doc.setAuthor(farmName);
  doc.setCreator(farmName);

  const [W, H] = r.landscape ? [841.89, 595.28] : [595.28, 841.89];
  const inner = W - MARGIN * 2;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - MARGIN;

  const text = (s: string, x: number, yy: number, o: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(s, { x, y: yy, font: o.font ?? reg, size: o.size ?? SIZE, color: o.color ?? COLOR.ink });

  // Title block
  text(farmName.toUpperCase(), MARGIN, y - 10, { font: bold, size: 9, color: COLOR.brand });
  y -= 34;
  text(r.title, MARGIN, y, { font: bold, size: 20 });
  y -= 18;
  text(r.subtitle, MARGIN, y, { size: 11, color: COLOR.muted });
  y -= 10;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: W - MARGIN, y }, thickness: 1, color: COLOR.line });
  y -= 22;

  if (r.summary?.length) {
    const w = inner / r.summary.length;
    r.summary.forEach((s, i) => {
      text(s.label, MARGIN + i * w, y, { size: 9, color: COLOR.muted });
      text(fit(s.value, bold, 14, w - 10), MARGIN + i * w, y - 18, { font: bold, size: 14 });
    });
    y -= 44;
  }

  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - MARGIN;
  };

  for (const t of r.tables) {
    const total = t.columns.reduce((a, c) => a + c.width, 0);
    const widths = t.columns.map((c) => (c.width / total) * inner);
    const xs = widths.map((_, i) => MARGIN + widths.slice(0, i).reduce((a, b) => a + b, 0));

    type RowStyle = { font: PDFFont; fill?: ReturnType<typeof rgb>; color?: ReturnType<typeof rgb> };
    /** Each cell's lines, and the row height they need. */
    const layout = (cells: Cell[], font: PDFFont) => {
      const parts = t.columns.map((c, i) => {
        const raw = cells[i];
        if (raw === undefined || raw === "") return [];
        return wrap(cellText(raw, c.kind), font, SIZE, widths[i]! - 8);
      });
      return { parts, height: ROW_H + (Math.max(1, ...parts.map((p) => p.length)) - 1) * LINE };
    };
    const drawRow = (cells: Cell[], o: RowStyle, before?: () => void) => {
      const { parts, height } = layout(cells, o.font);
      if (before && y - height < MARGIN + 10) {
        newPage();
        before();
      }
      if (o.fill) page.drawRectangle({ x: MARGIN, y: y - height + 6, width: inner, height, color: o.fill });
      t.columns.forEach((c, i) => {
        const right = c.kind === "number" || c.kind === "money";
        parts[i]!.forEach((s, k) => {
          const x = right ? xs[i]! + widths[i]! - 4 - o.font.widthOfTextAtSize(s, SIZE) : xs[i]! + 4;
          text(s, x, y - k * LINE, { font: o.font, color: o.color });
        });
      });
      y -= height;
    };
    const header = () => drawRow(t.columns.map((c) => c.label), { font: bold, fill: COLOR.head, color: COLOR.muted });

    if (y < MARGIN + ROW_H * 4) newPage();
    if (t.heading) {
      text(t.heading, MARGIN, y, { font: bold, size: 12 });
      y -= 20;
    }
    header();
    if (!t.rows.length && t.empty) {
      text(t.empty, MARGIN + 4, y, { color: COLOR.muted });
      y -= ROW_H;
    }
    t.rows.forEach((row, i) => drawRow(row, { font: reg, fill: i % 2 ? COLOR.zebra : undefined }, header));
    if (t.total) {
      if (y - layout(t.total, bold).height < MARGIN + 10) {
        newPage();
        header();
      }
      page.drawLine({ start: { x: MARGIN, y: y + ROW_H - 6 }, end: { x: W - MARGIN, y: y + ROW_H - 6 }, thickness: 1, color: COLOR.ink });
      drawRow(t.total, { font: bold });
    }
    y -= 16;
  }

  for (const n of r.notes ?? []) {
    if (y < MARGIN + 20) newPage();
    text(fit(n, reg, SIZE, inner), MARGIN, y, { color: COLOR.muted });
    y -= 14;
  }

  // Footer on every page
  const pages = doc.getPages();
  const made = `Made on ${formatDate(todayISO(), { day: "numeric", month: "long", year: "numeric" })}`;
  pages.forEach((p, i) => {
    p.drawText(made, { x: MARGIN, y: 20, size: 8, font: reg, color: COLOR.muted });
    const n = `Page ${i + 1} of ${pages.length}`;
    p.drawText(n, { x: W - MARGIN - reg.widthOfTextAtSize(n, 8), y: 20, size: 8, font: reg, color: COLOR.muted });
  });

  return doc.save();
}

/** The HTTP response for a report: a PDF download with this file name. */
export async function pdfResponse(r: Report, fileName: string, farmName: string) {
  const bytes = await renderReport(r, farmName);
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
