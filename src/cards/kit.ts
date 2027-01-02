import { clamp01, easeInOutCubic, easeOutCubic } from '../engine/ease';
import { wrapLines } from '../engine/overlay';
import type { Box, FaceTheme, Format } from '../engine/types';
import type { FaceContext } from './types';

export const FACE_W = 1200;
export const FACE_H = 1600;

/** Face size in pixels: tall cards for 9:16, wide ones for 16:9, 4:5 ones for posts. */
export const faceSize = (format: Format = '9:16'): { w: number; h: number } =>
  format === '16:9' ? { w: 1800, h: 1200 } : format === '4:5' ? { w: FACE_W, h: 1500 } : { w: FACE_W, h: FACE_H };
export const PAD = 72;
/** The header and footer on a card, in face pixels: big enough to read with the video on a phone. */
export const BRAND_SIZE = 48;
export const NUMBER_SIZE = 44;
export const FOOTER_SIZE = 44;
/** Baselines: the header's from the top, the footer's from the bottom. */
const HEADER_Y = 104;
const FOOTER_UP = 66;
// Text fonts are chosen per project (engine/fonts.ts); the board's tiles are always monospace.
// The first family of the stack ships with the app, the rest only covers glyphs it lacks.
export const MONO = '"Cascadia Mono", Consolas, "Courier New", monospace';

export { clamp01, easeInOutCubic, easeOutCubic, wrapLines };

/** 0..1 progress of `t` through the window [start, start + dur]. */
export const win = (t: number, start: number, dur: number): number => clamp01((t - start) / dur);

export const easeOutBack = (x: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

export const easeOutQuint = (x: number): number => 1 - Math.pow(1 - x, 5);

/** Seeded PRNG so "random" looks are identical on every run. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function withAlpha(color: string, a: number): string {
  // Accepts #rrggbb only; that is all the themes use.
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** Vertical theme gradient + header (brand, card number) + footer shared by most card types. */
export function drawBase(fc: FaceContext, opts: { gradient?: boolean; footer?: boolean } = {}): void {
  const { ctx, w, h, theme } = fc;
  if (opts.gradient !== false) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, theme.top);
    g.addColorStop(1, theme.bottom);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = theme.top;
  }
  ctx.fillRect(0, 0, w, h);
  drawChrome(fc, 1, opts.footer !== false);
}

/** Where each face's footer was last drawn, in face pixels, for whoever points at it. */
const footers = new WeakMap<object, Box>();
export const footerOn = (canvas: HTMLCanvasElement): Box | null => footers.get(canvas) ?? null;

export function drawChrome(fc: FaceContext, alpha = 1, footer = true): void {
  if (fc.bare) return;
  const { ctx, w, h, theme } = fc;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  // the video's header says the name; a card says it only when it goes out by itself
  if (fc.named) {
    ctx.fillStyle = theme.ink;
    ctx.font = fc.type.body(600, BRAND_SIZE);
    ctx.fillText(ellipsize(ctx, fc.brand, (w - PAD * 2) * 0.55), PAD, HEADER_Y);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = theme.muted;
  ctx.font = fc.type.body(500, NUMBER_SIZE);
  // the number is the card's place in the video; it is not typed by hand
  ctx.fillText(`${fc.index + 1}/${fc.total}`, w - PAD, HEADER_Y);
  if (footer) {
    ctx.textAlign = 'left';
    ctx.font = fc.type.body(500, FOOTER_SIZE);
    const words = ellipsize(ctx, fc.footer.trim(), w - PAD * 2);
    ctx.fillText(words, PAD, h - FOOTER_UP);
    const m = ctx.measureText(words);
    if (words) footers.set(ctx.canvas, { x: PAD, y: h - FOOTER_UP - m.fontBoundingBoxAscent, w: m.width, h: m.fontBoundingBoxAscent + m.fontBoundingBoxDescent });
    else footers.delete(ctx.canvas);
  }
  ctx.restore();
}

/** Shortens `text` with an ellipsis until it fits `maxW` in the context's current font. */
export function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (maxW <= 0) return '';
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text.trimEnd();
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1).trimEnd();
  return `${s}…`;
}

export interface FitOptions {
  maxW: number;
  maxLines: number;
  /** Starting font size; shrinks in steps until the text fits, never below `minSize`. */
  size: number;
  minSize: number;
  font: (size: number) => string;
  step?: number;
}

/**
 * Picks the largest font size at which `text` wraps into at most `maxLines` lines no wider than
 * `maxW`. At the minimum size, whatever still does not fit is cut with an ellipsis. Leaves the
 * chosen font set on the context.
 */
export function fitText(ctx: CanvasRenderingContext2D, text: string, o: FitOptions): { size: number; lines: string[]; cut: boolean } {
  const step = o.step ?? 4;
  let size = o.size;
  for (;;) {
    ctx.font = o.font(size);
    // one line past the limit is enough to know it does not fit
    const lines = wrapLines(ctx, text, o.maxW, o.maxLines + 1);
    const tooWide = lines.some((l) => ctx.measureText(l).width > o.maxW);
    if (lines.length <= o.maxLines && !tooWide) return { size, lines, cut: false };
    if (size - step < o.minSize) {
      const cut = lines.slice(0, o.maxLines);
      if (lines.length > o.maxLines && cut.length) cut[cut.length - 1] = `${cut[cut.length - 1]}…`;
      return { size, lines: cut.map((l) => ellipsize(ctx, l, o.maxW)), cut: true };
    }
    size -= step;
  }
}

/** Pre-wrapped lines, drawn like `drawWrapped`; returns the y of the line after the last. */
export function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineH: number,
  alphaOf: (line: number) => number = () => 1,
  riseOf: (line: number) => number = () => 0,
): number {
  lines.forEach((ln, i) => {
    const a = alphaOf(i);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillText(ln, x, y + i * lineH + riseOf(i));
    ctx.restore();
  });
  return y + lines.length * lineH;
}

/** Wrapped text block; returns the y just below the last line. */
export function drawWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  alphaOf: (line: number) => number = () => 1,
  riseOf: (line: number) => number = () => 0,
): number {
  const lines = wrapLines(ctx, text, maxW);
  lines.forEach((ln, i) => {
    const a = alphaOf(i);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillText(ln, x, y + i * lineH + riseOf(i));
    ctx.restore();
  });
  return y + lines.length * lineH;
}

/** Draw `img` into the rect like CSS object-fit: cover; `focusY` 0..1 picks which part shows. */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & { width: number; height: number },
  x: number,
  y: number,
  w: number,
  h: number,
  focusY = 0,
): void {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s;
  const sh = h / s;
  const sx = (img.width - sw) / 2;
  const sy = (img.height - sh) * clamp01(focusY);
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

let grainTile: HTMLCanvasElement | null = null;

/** Film grain, deterministic: one seeded noise tile drawn over the face. */
export function drawGrain(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number): void {
  if (!grainTile) {
    grainTile = document.createElement('canvas');
    grainTile.width = 512;
    grainTile.height = 512;
    const g = grainTile.getContext('2d')!;
    const img = g.createImageData(512, 512);
    const rand = rng(1234);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(rand() * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'overlay';
  for (let y = 0; y < h; y += 512) for (let x = 0; x < w; x += 512) ctx.drawImage(grainTile, x, y);
  ctx.restore();
}

/** Text laid out along a circle (centered on `angle`, radians, 0 = 3 o'clock, clockwise). */
export function textOnCircle(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  r: number,
  angle: number,
  tracking = 0,
): void {
  const widths = [...text].map((c) => ctx.measureText(c).width + tracking);
  const total = widths.reduce((a, b) => a + b, 0);
  let a = angle - total / r / 2;
  [...text].forEach((c, i) => {
    const half = widths[i] / r / 2;
    a += half;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(a + Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText(c, 0, 0);
    ctx.restore();
    a += half;
  });
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image: ${url}`));
    img.src = url;
  });
}

const screenCache = new Map<string, HTMLCanvasElement>();

/**
 * Generated stand-in for a screenshot: a plausible app screen (top bar, hero block, cards, chart)
 * in the card's palette. Used when a device mock has no image yet.
 */
export function placeholderScreen(w: number, h: number, theme: FaceTheme, seed: number): HTMLCanvasElement {
  const key = `${w}x${h}:${theme.top}:${theme.ink}:${seed}`;
  const hit = screenCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const rand = rng(seed);
  const dark = (parseInt(theme.top.slice(1), 16) >> 16) < 128;
  const bg = dark ? '#17181c' : '#fbfaf8';
  const fg = dark ? '#f3f1ec' : '#23221f';
  const soft = dark ? '#26272d' : '#efece6';
  const accent = theme.bottom;
  const u = w / 100;

  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // top bar
  g.fillStyle = fg;
  g.beginPath();
  g.arc(7 * u, 6 * u, 2.4 * u, 0, Math.PI * 2);
  g.fill();
  g.fillRect(14 * u, 5 * u, 22 * u, 2 * u);
  g.fillStyle = soft;
  for (let i = 0; i < 3; i++) g.fillRect((60 + i * 12) * u, 5 * u, 9 * u, 2 * u);
  // hero
  g.fillStyle = accent;
  roundRect(g, 5 * u, 13 * u, 90 * u, 30 * u, 3 * u);
  g.fill();
  g.fillStyle = bg;
  g.fillRect(9 * u, 19 * u, 44 * u, 4 * u);
  g.fillRect(9 * u, 26 * u, 32 * u, 2.4 * u);
  g.fillRect(9 * u, 31 * u, 26 * u, 2.4 * u);
  roundRect(g, 9 * u, 36 * u, 16 * u, 4 * u, 2 * u);
  g.fill();
  // stat cards
  for (let i = 0; i < 3; i++) {
    g.fillStyle = soft;
    roundRect(g, (5 + i * 31) * u, 48 * u, 28 * u, 16 * u, 2.4 * u);
    g.fill();
    g.fillStyle = fg;
    g.fillRect((8 + i * 31) * u, 52 * u, 10 * u, 1.8 * u);
    g.fillRect((8 + i * 31) * u, 56 * u, 16 * u, 4 * u);
  }
  // chart
  g.fillStyle = soft;
  roundRect(g, 5 * u, 68 * u, 90 * u, 26 * u, 2.4 * u);
  g.fill();
  g.fillStyle = accent;
  for (let i = 0; i < 14; i++) {
    const bh = (4 + rand() * 16) * u;
    g.fillRect((9 + i * 6) * u, 90 * u - bh, 3.6 * u, bh);
  }
  // list rows (fill the rest of tall screens)
  for (let y = 98; y * u < h; y += 9) {
    g.fillStyle = soft;
    roundRect(g, 5 * u, y * u, 90 * u, 7 * u, 2 * u);
    g.fill();
    g.fillStyle = fg;
    g.fillRect(9 * u, (y + 2.4) * u, (20 + rand() * 40) * u, 1.8 * u);
  }
  screenCache.set(key, c);
  return c;
}
