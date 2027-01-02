/**
 * What of a card is hard to read on a phone: words with little contrast against what is behind them,
 * and words too small. Each card is drawn twice, once noting every line of words and once without
 * them, to see what is under each. It measures reading, not taste, and blocks nothing. Collectible
 * cards are left out: their small print is part of their look.
 */
import { rendererFor } from '../cards';
import type { BlockKind } from '../cards/blocks';
import { GRID_MAX, gridBoxes, type GridCell } from '../cards/grid';
import { faceSize } from '../cards/kit';
import { shapeOf, type FaceContext } from '../cards/types';
import { typeface, type Fonts } from '../engine/fonts';
import type { FaceTheme, Format } from '../engine/types';

export interface Warning {
  kind: 'low contrast' | 'small text';
  /** The words, or the first of them. */
  words: string;
  /** Contrast against what is behind, as 'n:1'. */
  ratio?: number;
  needs?: number;
  /** About how large the words are on a phone, in points. */
  pt: number;
  /** Where on the card's face, for low contrast on a card that is not a grid. */
  box?: { x: number; y: number; w: number; h: number };
}

export interface ReviewInput {
  type: string;
  blocks?: BlockKind[];
  data: Record<string, unknown>;
  theme: FaceTheme;
  fonts: Fonts;
  format: Format;
}

/** Points on a phone for one pixel of a card's face: the video across the screen, a wide one with the phone on its side. */
const PHONE: Record<Format, number> = { '9:16': 0.24, '4:5': 0.29, '16:9': 0.27 };
/** Words smaller than this are hard to read. */
const SMALL = 6;
const AA = 4.5;
const AA_LARGE = 3;

interface Said {
  words: string;
  px: number;
  bold: boolean;
  rgb: [number, number, number];
  alpha: number;
  /** Points of the words' area, on the canvas. */
  at: [number, number][];
  box: { x: number; y: number; w: number; h: number };
}

const rgbOf = (style: unknown): { rgb: [number, number, number]; a: number } | null => {
  if (typeof style !== 'string') return null;
  if (style.startsWith('#')) {
    const n = parseInt(style.slice(1), 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const [r, g, b, a = 1] = (style.match(/[\d.]+/g) ?? []).map(Number);
  return b === undefined ? null : { rgb: [r, g, b], a };
};

const light = (r: number, g: number, b: number): number => {
  const part = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
};

const ratioOf = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

let writing: CanvasRenderingContext2D | null = null;
let bare: CanvasRenderingContext2D | null = null;

function sized(ctx: CanvasRenderingContext2D, w: number, h: number): CanvasRenderingContext2D {
  ctx.canvas.width = w;
  ctx.canvas.height = h;
  return ctx;
}

const context = (): CanvasRenderingContext2D => document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

/** The words a card writes and, over what each of them stands on, how they read. */
async function measure(input: ReviewInput, size: { w: number; h: number }, scale: number): Promise<Warning[]> {
  const type = rendererFor(input);
  const data = { ...(type.defaults as Record<string, unknown>), ...input.data };
  const prepared = type.prepare ? await type.prepare(data, input.theme) : null;
  const end = type.duration(data);
  const face = (ctx: CanvasRenderingContext2D): FaceContext => ({ ctx, w: size.w, h: size.h, theme: input.theme, type: typeface(input.fonts), brand: '', footer: '', index: 0, total: 1, bare: true, clock: end });
  // no await from here on: the two canvases are shared
  const first = sized((writing ??= context()), size.w, size.h);
  const said: Said[] = [];
  const write = CanvasRenderingContext2D.prototype.fillText;
  first.fillText = (words: string, x: number, y: number, max?: number): void => {
    if (max === undefined) write.call(first, words, x, y);
    else write.call(first, words, x, y, max);
    const color = rgbOf(first.fillStyle);
    const font = /(?:^|\s)([\d.]+)px/.exec(first.font);
    if (!color || !font || !/[\p{L}\p{N}]/u.test(words)) return;
    const m = first.measureText(words);
    const t = first.getTransform();
    const [left, right, top, foot] = [x - m.actualBoundingBoxLeft, x + m.actualBoundingBoxRight, y - m.actualBoundingBoxAscent, y + m.actualBoundingBoxDescent];
    const spot = (px: number, py: number): [number, number] => [t.a * px + t.c * py + t.e, t.b * px + t.d * py + t.f];
    const at: [number, number][] = [];
    for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) at.push(spot(left + ((i + 0.5) / 7) * (right - left), top + ((j + 0.5) / 3) * (foot - top)));
    const [bx, by] = spot(left, top);
    const k = Math.hypot(t.a, t.b);
    const alpha = first.globalAlpha * color.a;
    // watermarks and words off the card are not for reading
    if (alpha < 0.3 || !at.some(([px, py]) => px >= 0 && py >= 0 && px < size.w && py < size.h)) return;
    said.push({ words, px: Number(font[1]) * k, bold: /(^|\s)([6-9]00|bold)\s/.test(first.font), rgb: color.rgb, alpha, at, box: { x: bx, y: by, w: (right - left) * k, h: (foot - top) * k } });
  };
  try {
    type.draw(face(first), data, prepared, end);
  } finally {
    delete (first as unknown as Record<string, unknown>).fillText;
  }
  if (!said.length) return [];
  const second = sized((bare ??= context()), size.w, size.h);
  second.fillText = () => undefined;
  second.strokeText = () => undefined;
  try {
    type.draw(face(second), data, prepared, end);
  } finally {
    delete (second as unknown as Record<string, unknown>).fillText;
    delete (second as unknown as Record<string, unknown>).strokeText;
  }
  const px = second.getImageData(0, 0, size.w, size.h).data;
  let faint: Warning | null = null;
  let tiny: Warning | null = null;
  for (const s of said) {
    const ratios = s.at
      .filter(([x, y]) => x >= 0 && y >= 0 && x < size.w && y < size.h)
      .map(([x, y]) => {
        const i = (Math.floor(y) * size.w + Math.floor(x)) * 4;
        const under = [px[i], px[i + 1], px[i + 2]];
        const over = s.rgb.map((v, c) => v * s.alpha + under[c] * (1 - s.alpha));
        return ratioOf(light(over[0], over[1], over[2]), light(under[0], under[1], under[2]));
      })
      .sort((a, b) => a - b);
    const ratio = ratios[ratios.length >> 1];
    const pt = s.px * scale;
    const needs = pt >= 18 || (s.bold && pt >= 14) ? AA_LARGE : AA;
    const words = s.words.length > 30 ? `${s.words.slice(0, 29)}…` : s.words;
    if (ratio < needs - 0.1 && (!faint || ratio / needs < faint.ratio! / faint.needs!)) faint = { kind: 'low contrast', words, ratio: Math.floor(ratio * 10) / 10, needs, pt: Math.round(pt), box: s.box };
    if (pt < SMALL && (!tiny || pt < tiny.pt)) tiny = { kind: 'small text', words, pt: Math.round(pt * 10) / 10 };
  }
  return [faint, tiny].filter((w): w is Warning => !!w);
}

/** What of this card is hard to read: at most one warning of each kind. */
export async function reviewCard(input: ReviewInput): Promise<Warning[]> {
  if (input.type === 'collectible') return [];
  const face = faceSize(input.format);
  const scale = PHONE[input.format];
  if (input.type !== 'grid') {
    const type = rendererFor(input);
    return shapeOf(type, input.data as never) ? [] : measure(input, face, scale);
  }
  const linked = ((input.data.linked ?? []) as GridCell[]).slice(0, GRID_MAX);
  const boxes = linked.length ? gridBoxes(linked.length, face.w, face.h) : [];
  const worst = new Map<Warning['kind'], Warning>();
  for (const [i, cell] of linked.entries()) {
    if (cell.type === 'collectible') continue;
    const { w, h } = boxes[i];
    // as the grid draws it: a card of the cell's shape, scaled into the cell
    const size = w > h ? { w: 1800, h: Math.round((1800 * h) / w) } : { w: 1200, h: Math.round((1200 * h) / w) };
    for (const found of await measure({ ...cell, fonts: input.fonts, format: input.format }, size, (scale * w) / size.w)) {
      const had = worst.get(found.kind);
      if (!had || (found.kind === 'small text' ? found.pt < had.pt : found.ratio! < had.ratio!)) worst.set(found.kind, { ...found, box: undefined });
    }
  }
  return [...worst.values()];
}

/** A warning in words. */
export const warningText = (w: Warning): string =>
  w.kind === 'low contrast' ? `“${w.words}” is ${w.ratio!.toFixed(1)}:1 against what is behind it. It needs ${w.needs}:1.` : `“${w.words}” is about ${Math.round(w.pt)} pt on a phone. Hard to read.`;
