import { clamp01, easeInOutCubic, easeOutCubic, roundRect, win } from '../kit';
import { drawFramed, framingOf, type Side } from '../framing';
import { frameOf, loadPicture, type Picture } from '../picture';
import { IMAGE_CORNER } from './image';
import type { LargeBlock } from './types';

/** Room under the frame for the two labels, so they never cover the screens. */
const LABELS = 92;
/** The shape of the frame while there is no picture to take it from: a phone screen. */
const SAMPLE = { width: 600, height: 1080 };

/** Where the divider is at time `t`: 1 shows only Before, 0 only After. */
export function splitAt(t: number, end: unknown): number {
  if (end === 'after' || t < 3.4) return 1 - easeInOutCubic(win(t, 1.4, 1.3));
  return 0.5 * easeInOutCubic(win(t, 3.4, 0.8));
}

interface Pair {
  before: Picture | null;
  after: Picture | null;
}

/** Two screens in one frame, and a divider that slides from the first to the second. */
export const compare: LargeBlock = {
  kind: 'compare',
  label: 'Before & after',
  large: true,
  fields: [
    { key: 'compareBefore', label: 'Before picture', kind: 'image', compare: true },
    // the first field's editor handles these too
    { key: 'compareAfter', label: 'After picture', kind: 'image', showIf: () => false },
    { key: 'compareBeforeLabel', label: 'Before label', kind: 'text', showIf: () => false },
    { key: 'compareAfterLabel', label: 'After label', kind: 'text', showIf: () => false },
    { key: 'compareEnd', label: 'Ends on', kind: 'select', options: ['half', 'after'], showIf: () => false },
  ],
  defaults: { compareBefore: '', compareAfter: '', compareBeforeLabel: 'Before', compareAfterLabel: 'After', compareEnd: 'half' },
  duration: (d) => (d.compareEnd === 'after' ? 3.4 : 4.2),
  async prepare(d): Promise<Pair> {
    // a missing or broken file falls back to the sample, not to a failed render
    const load = (src: unknown): Promise<Picture | null> => (typeof src === 'string' && src ? loadPicture(src).catch(() => null) : Promise.resolve(null));
    const [before, after] = await Promise.all([load(d.compareBefore), load(d.compareAfter)]);
    return { before, after };
  },
  top: (d, landscape) => (landscape || d.title === '' ? 170 : 440),
  draw(fc, d, prepared, t, box) {
    const { ctx, type, theme } = fc;
    const pair = prepared as Pair | undefined;
    const before = pair?.before ? frameOf(pair.before, fc.clock) : null;
    const after = pair?.after ? frameOf(pair.after, fc.clock) : null;
    // the frame takes the shape of the screen, so nothing is cut off
    const shape = before ?? after ?? SAMPLE;
    const s = Math.min(box.w / shape.width, (box.h - LABELS) / shape.height);
    const w = Math.round(shape.width * s);
    const h = Math.round(shape.height * s);
    const x = Math.round(box.x + (box.w - w) / 2);
    const y = Math.round(box.y + (box.h - LABELS - h) / 2);
    const area = { x, y, w, h };
    const a = easeOutCubic(win(t, 0.15, 0.8));
    // the image editor shows one screen at a time, whole
    const solo = d.compareShow as Side | undefined;
    const p = solo ? (solo === 'Before' ? 1 : 0) : (fc.split ?? splitAt(t, d.compareEnd));
    const cut = x + w * p;
    const radius = Math.min(IMAGE_CORNER, h / 8);

    ctx.save();
    ctx.globalAlpha = clamp01(a * 2);
    ctx.translate(0, (1 - a) * 60);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.22)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 16;
    roundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRect(ctx, x, y, w, h, radius);
    ctx.clip();
    fc.onPicture?.(area);
    const side = (picture: typeof before, done: boolean, from: number, to: number): void => {
      if (to - from <= 0.5) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(from, y, to - from, h);
      ctx.clip();
      if (picture) drawFramed(ctx, picture, area, framingOf(d[done ? 'compareAfterFrame' : 'compareBeforeFrame']));
      else drawSample(ctx, x, y, w, h, done);
      ctx.restore();
    };
    side(before, false, x, cut);
    side(after, true, cut, x + w);
    // the divider and its handle; gone once it reaches an edge
    // in the viewer's hand it stays in sight, to be taken back
    const show = solo ? 0 : fc.split === undefined ? clamp01(Math.min(p, 1 - p) * 12) : 1;
    if (show > 0.05) divider(ctx, cut, y, h, Math.min(40, w / 8), show);
    ctx.restore();

    // the label of the side that shows more is the solid one
    ctx.font = type.body(700, 36);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const ph = 64;
    const py = y + h + 24;
    const bt = String(d.compareBeforeLabel ?? '').trim();
    const at = String(d.compareAfterLabel ?? '').trim();
    const most = (box.w - 24) / 2;
    const width = (text: string): number => Math.min(most, ctx.measureText(text).width + 48);
    const row = Math.max(w, width(bt) + width(at) + 24);
    const left = x + w / 2 - row / 2;
    const label = (text: string, px: number, on: number): void => {
      if (!text) return;
      const pw = width(text);
      const base = ctx.globalAlpha;
      roundRect(ctx, px, py, pw, ph, ph / 2);
      ctx.fillStyle = theme.ink;
      ctx.globalAlpha = base * on;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = theme.ink;
      ctx.globalAlpha = base * 0.3;
      ctx.stroke();
      ctx.globalAlpha = base;
      ctx.fillStyle = on > 0.5 ? theme.top : theme.ink;
      ctx.fillText(text, px + pw / 2, py + ph / 2 + 2, pw - 32);
    };
    label(bt, left, clamp01((p - 0.35) * 6));
    label(at, left + row - width(at), clamp01((0.65 - p) * 6));
    ctx.restore();
  },
};

function divider(ctx: CanvasRenderingContext2D, cut: number, y: number, h: number, r: number, show: number): void {
  const k = r / 40;
  ctx.save();
  ctx.globalAlpha *= show;
  ctx.save();
  ctx.shadowColor = `rgba(0,0,0,${0.55 * show})`;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#fff';
  ctx.fillRect(cut - 4 * k, y, 8 * k, h);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(cut - 6 * k, y, 2 * k, h);
  ctx.fillRect(cut + 4 * k, y, 2 * k, h);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(cut, y + h / 2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#17181b';
  ctx.lineWidth = 6 * k;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cut + dir * 10 * k, y + h / 2 - 12 * k);
    ctx.lineTo(cut + dir * 22 * k, y + h / 2);
    ctx.lineTo(cut + dir * 10 * k, y + h / 2 + 12 * k);
    ctx.stroke();
  }
  ctx.restore();
}

/** A stand-in screen: a crowded grey form before, a clear page with one button after. */
function drawSample(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, done: boolean): void {
  const u = w / 100;
  const v = h / 180;
  const bar = (bx: number, by: number, bw: number, bh: number, color: string, r = 2): void => {
    roundRect(ctx, x + bx * u, y + by * v, bw * u, bh * v, r * u);
    ctx.fillStyle = color;
    ctx.fill();
  };
  ctx.fillStyle = done ? '#ffffff' : '#d9d8d4';
  ctx.fillRect(x, y, w, h);
  if (done) {
    bar(10, 16, 48, 9, '#17181b');
    bar(10, 30, 30, 4, '#b9b9be');
    bar(10, 46, 80, 26, '#f0f0f2', 4);
    for (const top of [86, 108]) bar(10, top, 80, 13, '#ececef', 3);
    bar(10, 150, 80, 15, '#17181b', 7.5);
  } else {
    ctx.fillStyle = '#55585f';
    ctx.fillRect(x, y, w, 20 * v);
    bar(8, 26, 84, 8, '#f7e9a8');
    for (let i = 0; i < 8; i++) {
      bar(8, 40 + i * 14, 26, 3, '#8a8a86', 1);
      bar(8, 45 + i * 14, 84, 7, '#ffffff', 1);
    }
    for (const left of [8, 37, 66]) bar(left, 158, 26, 9, '#9a9a96', 1);
  }
}
