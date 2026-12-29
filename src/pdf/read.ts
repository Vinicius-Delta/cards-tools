/**
 * What is on each page of a PDF, as a slide of the import (project/from-slides.ts). A PDF only says
 * where letters, shapes and pictures sit, so titles, lists, columns, tables and charts are told
 * apart by their size and place. Runs in the page that draws them (page.ts).
 */
import { OPS, Util, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import type { SlideInfo, SlidePart } from '../project/from-slides';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Line {
  text: string;
  x0: number;
  x1: number;
  y: number;
  size: number;
}

interface Drawn {
  /** Shapes that are more than an underline or the page's own background. */
  shapes: (Box & { filled: boolean })[];
  pictures: Box[];
}

type Matrix = number[];

/** A box in a shape's own space, where it lands on the page. */
function placed(m: Matrix, x0: number, y0: number, x1: number, y1: number): Box {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    xs.push(m[0] * x + m[2] * y + m[4]);
    ys.push(m[1] * x + m[3] * y + m[5]);
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

async function drawn(page: PDFPageProxy, view: Matrix, width: number, height: number): Promise<Drawn> {
  const ops = await page.getOperatorList();
  const out: Drawn = { shapes: [], pictures: [] };
  const area = width * height;
  const stack: Matrix[] = [];
  let m: Matrix = view;
  const fills: number[] = [OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke];
  const images: number[] = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const f = ops.fnArray[i];
    const a = ops.argsArray[i];
    if (f === OPS.save) stack.push(m);
    else if (f === OPS.restore) m = stack.pop() ?? m;
    else if (f === OPS.transform) m = Util.transform(m, a);
    else if (f === OPS.paintFormXObjectBegin) {
      stack.push(m);
      if (a?.[0]) m = Util.transform(m, a[0]);
    } else if (f === OPS.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (images.includes(f)) {
      const box = placed(m, 0, 0, 1, 1);
      if (box.w * box.h > area * 0.04) out.pictures.push(box);
    } else if (f === OPS.constructPath) {
      const [paint, , bounds] = a as [number, unknown, ArrayLike<number> | null];
      if (paint === OPS.endPath || !bounds || bounds.length < 4) continue;
      const box = placed(m, bounds[0], bounds[1], bounds[2], bounds[3]);
      if (box.w * box.h > area * 0.9) continue;
      // an underline or a short rule is part of the text
      if (Math.min(box.w, box.h) < 3 && Math.max(box.w, box.h) < width * 0.4) continue;
      out.shapes.push({ ...box, filled: fills.includes(paint) });
    }
  }
  return out;
}

/** The words of a page as lines, in page coordinates from the top left. */
async function lines(page: PDFPageProxy, view: Matrix): Promise<Line[]> {
  const { items } = await page.getTextContent();
  const out: Line[] = [];
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const t = Util.transform(view, item.transform);
    // a watermark or an axis label, set at an angle
    if (Math.abs(Math.atan2(t[1], t[0])) > 0.1) continue;
    const x = t[4];
    const y = t[5];
    const size = Math.hypot(t[2], t[3]);
    let line = out.find((l) => Math.abs(l.y - y) < size * 0.4 && x >= l.x0 - 1 && x - l.x1 < Math.max(size, l.size) * 1.8);
    if (!line) out.push((line = { text: '', x0: x, x1: x, y, size }));
    line.text += (line.text && x - line.x1 > size * 0.15 && !/\s$/.test(line.text) ? ' ' : '') + item.str;
    line.x1 = Math.max(line.x1, x + item.width);
    line.size = Math.max(line.size, size);
  }
  for (const l of out) l.text = l.text.replace(/\s+/g, ' ').trim();
  return out.filter((l) => l.text).sort((a, b) => a.y - b.y || a.x0 - b.x0);
}

const edge = (l: Line, height: number): boolean => l.y < height * 0.08 || l.y > height * 0.92;
const sameAs = (l: Line): string => l.text.toLowerCase().replace(/\d+/g, '#');
/** A page number on its own, or "… page 7" in a footer. */
const PAGE_NUMBER = /^(page\s*)?\d{1,4}(\s*(\/|of)\s*\d{1,4})?$|\bpage\s+\d{1,4}$/i;

/** The size most letters are set in. */
function bodySize(all: Line[]): number {
  const count = new Map<number, number>();
  for (const l of all) count.set(Math.round(l.size), (count.get(Math.round(l.size)) ?? 0) + l.text.length);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** Rows of cells side by side. */
function isTable(all: Line[], ruled: boolean): boolean {
  const rows: Line[][] = [];
  for (const l of all) {
    const row = rows.find((r) => Math.abs(r[0].y - l.y) < l.size * 0.4);
    if (row) row.push(l);
    else rows.push([l]);
  }
  const short = (r: Line[]): boolean => r.every((l) => l.text.length <= 40);
  return rows.filter((r) => r.length >= 3 && short(r)).length >= 3 || (ruled && rows.filter((r) => r.length >= 2 && short(r)).length >= 3);
}

/** Bars: filled shapes standing on one line, of different lengths. */
function isBarChart(shapes: Drawn['shapes']): boolean {
  const filled = shapes.filter((s) => s.filled && s.w > 4 && s.h > 4);
  const bars = (foot: (s: Box) => number, long: (s: Box) => number): boolean =>
    filled.some((a) => {
      const row = filled.filter((b) => Math.abs(foot(a) - foot(b)) < 2);
      return row.length >= 3 && new Set(row.map((s) => Math.round(long(s) / 4))).size >= 3;
    });
  return bars((s) => s.y + s.h, (s) => s.h) || bars((s) => s.x, (s) => s.w);
}

/** The lines in reading order: down the left column, then down the right one. */
function inOrder(all: Line[], width: number): { lines: Line[]; columns: boolean } {
  for (const gutter of all.filter((l) => l.x0 > width * 0.42 && l.x0 < width * 0.66).map((l) => l.x0 - 2)) {
    const left = all.filter((l) => l.x1 <= gutter);
    const right = all.filter((l) => l.x0 >= gutter);
    if (left.length < 4 || right.length < 4) continue;
    const across = all.filter((l) => l.x0 < gutter && l.x1 > gutter);
    const top = Math.min(left[0].y, right[0].y);
    // lines across the whole page come above the columns or below them
    if (across.some((l) => l.y > top && l.y < Math.max(left[left.length - 1].y, right[right.length - 1].y))) continue;
    return { lines: [...across.filter((l) => l.y <= top), ...left, ...right, ...across.filter((l) => l.y > top)], columns: true };
  }
  return { lines: all, columns: false };
}

const BULLET = /^\s*[•▪‣●○◦■–—\uf0b7\uf0a7-]\s+/;
const NUMBER = /^\s*\d{1,2}[.)]\s+/;

/** Lines as paragraphs and lists. A wrapped line goes on with the one above it. */
function partsOf(all: Line[]): SlidePart[] {
  const out: SlidePart[] = [];
  let last: Line | undefined;
  /** Where the words of the list item being read start. */
  let item = 0;
  const join = (a: string, b: string): string => (/\p{L}-$/u.test(a) && /^\p{Ll}/u.test(b) ? a.slice(0, -1) + b : `${a} ${b}`);
  for (const l of all) {
    const near = !!last && l.y > last.y && l.y - last.y < l.size * 1.9 && Math.abs(l.size - last.size) < 1.5;
    const mark = BULLET.exec(l.text) ?? NUMBER.exec(l.text);
    const prev = out[out.length - 1];
    if (mark) {
      const style = BULLET.test(l.text) ? 'plain' : 'numbered';
      const text = l.text.slice(mark[0].length);
      if (prev?.kind === 'list' && prev.style === style) prev.items.push(text);
      else out.push({ kind: 'list', style, items: [text] });
      item = l.x0;
    } else if (near && prev?.kind === 'list' && l.x0 > item + l.size * 0.5) {
      prev.items[prev.items.length - 1] = join(prev.items[prev.items.length - 1], l.text);
    } else if (near && prev?.kind === 'text') prev.body = join(prev.body, l.text);
    else out.push({ kind: 'text', body: l.text });
    last = l;
  }
  return out;
}

/** The title: the biggest words near the top, when they stand out. */
function titleOf(all: Line[], body: number, height: number): { title: string; rest: Line[] } {
  const top = all.filter((l) => l.y < height * 0.6).sort((a, b) => b.size - a.size || a.y - b.y)[0];
  if (!top) return { title: '', rest: all };
  const next = Math.max(0, ...all.filter((l) => l !== top && Math.abs(l.size - top.size) > 0.5).map((l) => l.size));
  const stands = top.size >= body * 1.25 || (next > 0 && top.size >= next * 1.2) || all.length <= 2;
  if (!stands || BULLET.test(top.text)) return { title: '', rest: all };
  const used = [top];
  // a long title wraps
  for (const l of all) {
    const above = used[used.length - 1];
    if (l !== top && l.y > above.y && l.y - above.y < top.size * 1.6 && Math.abs(l.size - top.size) <= 0.5) used.push(l);
  }
  const title = used.map((l) => l.text).join(' ');
  if (title.length > 120) return { title: '', rest: all };
  return { title, rest: all.filter((l) => !used.includes(l)) };
}

/** The words outside a chart or a ruled table: its labels and cells are not text of the page. */
function outside(all: Line[], shapes: Box[], margin: number): Line[] {
  if (!shapes.length) return all;
  const left = Math.min(...shapes.map((s) => s.x));
  const top = Math.min(...shapes.map((s) => s.y));
  const right = Math.max(...shapes.map((s) => s.x + s.w));
  const bottom = Math.max(...shapes.map((s) => s.y + s.h));
  return all.filter((l) => {
    const x = (l.x0 + l.x1) / 2;
    const m = l.size * margin;
    return x < left - m || x > right + m || l.y < top - m || l.y > bottom + m;
  });
}

/** A drawing of boxes or arrows with a word in each. */
function isFlow(all: Line[], shapes: Drawn['shapes'], area: number): boolean {
  const boxes = shapes.filter((s) => s.filled && s.w * s.h < area * 0.1 && s.h > 12);
  const labelled = boxes.filter((b) => all.some((l) => l.text.length <= 24 && (l.x0 + l.x1) / 2 > b.x && (l.x0 + l.x1) / 2 < b.x + b.w && l.y > b.y && l.y < b.y + b.h));
  return labelled.length >= 3;
}

/** `crop` draws a part of a page as a picture of its own. */
export async function readPages(doc: PDFDocumentProxy, count: number, crop: (page: number, box: Box) => Promise<Uint8Array>): Promise<SlideInfo[]> {
  const read: { lines: Line[]; drawn: Drawn; width: number; height: number }[] = [];
  for (let n = 1; n <= count; n++) {
    const page = await doc.getPage(n);
    const { width, height, transform } = page.getViewport({ scale: 1 });
    read.push({ lines: await lines(page, transform), drawn: await drawn(page, transform, width, height), width, height });
  }
  // running heads and feet: the same words at the edge of page after page
  const seen = new Map<string, number>();
  for (const p of read) for (const key of new Set(p.lines.filter((l) => edge(l, p.height)).map(sameAs))) seen.set(key, (seen.get(key) ?? 0) + 1);
  const often = Math.max(2, Math.ceil(count / 2));

  const out: SlideInfo[] = [];
  for (const [i, p] of read.entries()) {
    const info: SlideInfo = { n: i + 1, hidden: false, title: '', parts: [], pictures: [], otherPictures: 0, chart: false, table: false, diagram: false, embedded: false };
    out.push(info);
    const body = bodySize(p.lines);
    const words = p.lines.filter((l) => !(edge(l, p.height) && ((seen.get(sameAs(l)) ?? 0) >= often || PAGE_NUMBER.test(l.text) || (l.y > p.height * 0.92 && l.size < body * 0.95))));
    const whole = p.drawn.pictures.some((b) => b.w * b.h > p.width * p.height * 0.85);
    info.scan = whole;
    if (!words.length) {
      info.scan = true;
      continue;
    }
    info.table = isTable(words, p.drawn.shapes.length >= 6);
    info.chart = !info.table && isBarChart(p.drawn.shapes);
    info.diagram = !info.table && !info.chart && (p.drawn.shapes.length >= 8 || isFlow(words, p.drawn.shapes, p.width * p.height));
    const order = inOrder(words, p.width);
    const { title, rest } = titleOf(order.lines, body, p.height);
    info.title = title;
    info.parts = partsOf(info.chart ? outside(rest, p.drawn.shapes, 2.5) : info.table ? outside(rest, p.drawn.shapes, 0.5) : rest);
    info.columns = order.columns && !info.table && !info.chart && !info.diagram;
    if (whole) continue;
    for (const [k, box] of p.drawn.pictures.entries()) {
      // one is all a card takes; knowing there are more is enough
      if (k > 1) break;
      info.pictures.push({ name: `page-${i + 1}-picture-${k + 1}.png`, bytes: await crop(i + 1, box) });
    }
  }
  return out;
}
