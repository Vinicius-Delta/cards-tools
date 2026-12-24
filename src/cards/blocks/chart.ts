/**
 * Numbers shown as something to look at: a field of 100 dots that light up (a proportion), two
 * towers of blocks (before and after), or a month where the days something took fall away until
 * the days it takes now are left. Each is drawn in a 1000 wide space and scaled to its area.
 */
import { contrast, fromOklch, mix, toOklch } from '../../project/color';
import { clamp01, easeInOutCubic, easeOutCubic, ellipsize, roundRect, win } from '../kit';
import type { FaceContext } from '../types';
import type { LargeBlock } from './types';

const W = 1000;
const H = 850;
const MAX_TOWER = 12;
/** Four weeks: what the calendar can show. */
const MONTH = 28;

/** The theme's own color, lightened or darkened until it stands clear of the card. */
function accentOf({ theme }: FaceContext): string {
  const c = toOklch(theme.holo?.color ?? theme.ink);
  const step = toOklch(theme.top).l < 0.5 ? 0.01 : -0.01;
  let l = c.l;
  let out = fromOklch(l, c.c, c.h);
  while (contrast(out, theme.top) < 3.2 && l + step > 0 && l + step < 1) out = fromOklch((l += step), c.c, c.h);
  return out;
}

const fmt = (n: number, decimals: number): string => n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
const decimalsOf = (n: number): number => Math.min(2, (String(n).split('.')[1] ?? '').length);
/** `value` counting up from zero, written with the decimals it ends with. */
const counting = (value: number, t: number, start: number, dur: number): string => fmt(value * easeOutCubic(win(t, start, dur)), decimalsOf(value));
/** Past the end and back, for things that land. */
const land = (p: number): number => 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);

/** The largest size up to `size` at which `text` fits in `maxW`. */
function sized(fc: FaceContext, text: string, maxW: number, size: number, font: (s: number) => string): void {
  fc.ctx.font = font(size);
  const w = fc.ctx.measureText(text).width;
  if (w > maxW) fc.ctx.font = font(Math.floor((size * maxW) / w));
}

function dots(fc: FaceContext, d: any, t: number): void {
  const { ctx, theme, type } = fc;
  const share = Math.max(0, d.dotsValue / Math.max(d.dotsTotal, 1e-9));
  const percent = Math.round(share * 100);
  const lit = Math.min(100, percent);
  const accent = accentOf(fc);
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.ink;
  sized(fc, `${percent}%`, W, 210, (s) => type.display(400, s));
  ctx.fillText(`${Math.round(percent * easeOutCubic(win(t, 0.35, 1.5)))}%`, W / 2, 160);
  ctx.fillStyle = theme.muted;
  ctx.font = type.body(500, 42 * type.k);
  ctx.fillText(ellipsize(ctx, d.dotsLabel, W), W / 2, 232);
  const step = 56;
  const x0 = W / 2 - step * 4.5;
  const off = mix(theme.top, theme.ink, 0.13);
  for (let i = 0; i < 100; i++) {
    const x = x0 + (i % 10) * step;
    const y = 270 + step / 2 + Math.floor(i / 10) * step;
    ctx.fillStyle = off;
    ctx.beginPath();
    ctx.arc(x, y, step * 0.36, 0, Math.PI * 2);
    ctx.fill();
    const p = i < lit ? win(t, 0.35 + (i / lit) * 1.3, 0.3) : 0;
    if (p > 0) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0, step * 0.36 * land(p)), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** A round amount for one block, so the taller tower has at most `MAX_TOWER` of them. */
function blockUnit(max: number): number {
  if (!(max > 0)) return 1;
  const target = max / MAX_TOWER;
  const scale = Math.pow(10, Math.floor(Math.log10(target)));
  return ([1, 2, 3, 4, 5, 6, 8, 10].find((s) => s * scale >= target - 1e-9) ?? 10) * scale;
}

/** One isometric block: left, right and top faces, its lowest point at (x, y). */
function cube(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, h: number, color: string): void {
  const o = toOklch(color);
  const face = (l: number, pts: [number, number][]): void => {
    ctx.fillStyle = fromOklch(Math.min(0.97, Math.max(0.05, o.l + l)), o.c, o.h);
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fill();
  };
  const d = a / 2;
  face(0, [[x - a, y - d], [x, y], [x, y - h], [x - a, y - d - h]]);
  face(-0.09, [[x, y], [x + a, y - d], [x + a, y - d - h], [x, y - h]]);
  face(0.1, [[x - a, y - d - h], [x, y - h], [x + a, y - d - h], [x, y - 2 * d - h]]);
}

/** How the change reads: "4×" from double up, else a percentage; nothing to compare with zero. */
export function changeLabel(before: number, after: number): string {
  if (!(before > 0) || after < 0 || after === before) return '';
  const ratio = after / before;
  if (ratio >= 2) return `${fmt(ratio, ratio >= 10 || Number.isInteger(ratio) ? 0 : 1)}×`;
  const pct = Math.round((ratio - 1) * 100);
  return pct ? `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%` : '';
}

function towers(fc: FaceContext, d: any, t: number): void {
  const { ctx, theme, type } = fc;
  const before = Math.max(0, d.towerBefore);
  const after = Math.max(0, d.towerAfter);
  const unit = blockUnit(Math.max(before, after));
  const short = Math.min(before, after) / unit;
  // with room above the shorter tower the change is written there, else on a line of its own
  const above = short <= 5;
  const a = 130;
  const h = above ? 34 : 24;
  const gap = above ? 7 : 5;
  const base = above ? 660 : 690;
  const xs = [W * 0.28, W * 0.72];
  const side: [number, number, string, string, number][] = [
    [xs[0], before, mix(theme.top, theme.ink, 0.42), 'Before', 0.3],
    [xs[1], after, accentOf(fc), 'After', 0.75],
  ];
  for (const [x, value, color, name, start] of side) {
    const count = value / unit;
    // anything above zero shows at least a slab
    const n = value > 0 ? Math.max(1, Math.ceil(count - 0.02)) : 0;
    ctx.fillStyle = mix(theme.top, theme.ink, 0.1);
    ctx.beginPath();
    ctx.ellipse(x, base - a / 2 + 8, a * 1.25, a * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < n; i++) {
      const p = win(t, start + i * 0.09, 0.28);
      if (p <= 0) break;
      // the top block is as tall as what is left over
      const part = Math.max(0.12, Math.min(1, count - i));
      ctx.globalAlpha = clamp01(p * 3);
      cube(ctx, x, base - i * (h + gap) - (1 - land(p)) * 90, a, h * part, color);
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.ink;
    sized(fc, fmt(value, decimalsOf(value)), a * 2.6, 108, (s) => type.display(400, s));
    ctx.fillText(counting(value, t, start, n * 0.09 + 0.3), x, base + 110);
    ctx.fillStyle = theme.muted;
    ctx.font = type.body(500, 40 * type.k);
    ctx.fillText(name, x, base + 160);
  }
  const change = changeLabel(before, after);
  const k = easeOutCubic(win(t, 2.1, 0.5));
  if (k <= 0) return;
  const x = above ? xs[before <= after ? 0 : 1] : W / 2;
  const y = above ? 190 : 110;
  ctx.globalAlpha = k;
  ctx.textAlign = 'center';
  if (change) {
    ctx.fillStyle = theme.ink;
    sized(fc, change, a * 2.8, above ? 170 : 120, (s) => type.display(400, s));
    ctx.fillText(change, x, y + (1 - k) * 30);
  }
  ctx.fillStyle = theme.muted;
  ctx.font = type.body(500, 34 * type.k);
  ctx.fillText(ellipsize(ctx, d.towerUnit, above ? a * 3 : W), x, y + (above ? 62 : 52));
  ctx.globalAlpha = 1;
}

const wholeDays = (n: number): number => Math.max(0, Math.round(n));
const days = (n: number): string => (n === 1 ? '1 day' : `${n} days`);

function calendar(fc: FaceContext, d: any, t: number): void {
  const { ctx, theme, type } = fc;
  // the words say what was typed; the month only has room for so many squares
  const typed = { before: wholeDays(d.daysBefore), now: wholeDays(d.daysNow) };
  const before = Math.min(MONTH, typed.before);
  const after = Math.min(MONTH, typed.now);
  const taken = Math.max(before, after);
  const accent = accentOf(fc);
  const off = mix(theme.top, theme.ink, 0.1);
  const used = mix(theme.top, theme.ink, 0.42);
  const size = 108;
  const gap = 16;
  const x0 = W / 2 - (7 * size + 6 * gap) / 2;
  const y0 = 256;
  // first the days it took, one by one, then the change to the days it takes
  const stagger = Math.min(0.065, 1 / Math.max(1, before));
  const turn = easeInOutCubic(win(t, 1.6, 0.6));
  for (let i = 0; i < MONTH; i++) {
    const x = x0 + (i % 7) * (size + gap);
    const y = y0 + Math.floor(i / 7) * (size + gap);
    ctx.fillStyle = off;
    roundRect(ctx, x, y, size, size, 24);
    ctx.fill();
    if (i >= taken) continue;
    // a day the old way had fills in first; a day only the new way has arrives with the change
    const p = i < before ? win(t, 0.25 + i * stagger, 0.25) : win(t, 1.6 + (i - before) * stagger, 0.25);
    // the days that are no longer needed leave from the last one back
    const leave = i < after ? 0 : clamp01(turn * 1.6 - ((before - 1 - i) / Math.max(1, before - after)) * 0.6);
    const s = size * land(p) * (1 - leave);
    if (p <= 0 || s <= 1) continue;
    ctx.fillStyle = i < after && turn > 0 ? mix(used, accent, turn) : used;
    roundRect(ctx, x + (size - s) / 2, y + (size - s) / 2, s, s, 24 * (s / size));
    ctx.fill();
  }
  const shown = turn > 0 ? Math.round(typed.before + (typed.now - typed.before) * turn) : Math.round(typed.before * win(t, 0.25, before * stagger + 0.2));
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.ink;
  sized(fc, days(typed.now), W, 170, (s) => type.display(400, s));
  ctx.fillText(days(shown), W / 2, 132);
  ctx.fillStyle = theme.muted;
  ctx.font = type.body(500, 38 * type.k);
  ctx.fillText(ellipsize(ctx, d.daysLabel, W), W / 2, 222);
  const k = easeOutCubic(win(t, 2.2, 0.4));
  if (k <= 0 || typed.before === typed.now) return;
  ctx.globalAlpha = k;
  ctx.fillText(`it used to take ${typed.before}`, W / 2, 804);
  ctx.globalAlpha = 1;
}

const isTowers = (d: Record<string, unknown>): boolean => d.chartView === 'towers';
const isDays = (d: Record<string, unknown>): boolean => d.chartView === 'calendar';
const isDots = (d: Record<string, unknown>): boolean => !isTowers(d) && !isDays(d);

export const chart: LargeBlock = {
  kind: 'chart',
  label: 'Chart',
  large: true,
  fields: [
    { key: 'chartView', label: 'View', kind: 'select', options: ['dots', 'towers', 'calendar'], optionLabels: ['Dots', 'Towers', 'Calendar'], segmented: true },
    { key: 'dotsValue', label: 'Value', kind: 'number', min: 0, showIf: isDots },
    { key: 'dotsTotal', label: 'Out of', kind: 'number', min: 1, showIf: isDots },
    { key: 'dotsLabel', label: 'What it means', kind: 'text', showIf: isDots },
    { key: 'towerBefore', label: 'Before', kind: 'number', min: 0, showIf: isTowers },
    { key: 'towerAfter', label: 'After', kind: 'number', min: 0, showIf: isTowers },
    { key: 'towerUnit', label: 'Unit', kind: 'text', showIf: isTowers },
    { key: 'daysBefore', label: 'Days before', kind: 'number', min: 0, max: MONTH, showIf: isDays },
    { key: 'daysNow', label: 'Days now', kind: 'number', min: 0, max: MONTH, showIf: isDays, hint: `Up to ${MONTH} days fit.` },
    { key: 'daysLabel', label: 'What it means', kind: 'text', showIf: isDays },
  ],
  defaults: { chartView: 'dots', dotsValue: 73, dotsTotal: 100, dotsLabel: 'of teams ship every week', towerBefore: 12, towerAfter: 48, towerUnit: 'deploys a week', daysBefore: 14, daysNow: 2, daysLabel: 'to ship a change' },
  duration: () => 3,
  top: (d, landscape) => (landscape || d.title === '' ? 170 : 520),
  draw(fc, d, _prep, t, box) {
    const { ctx } = fc;
    const s = Math.min(1, box.w / W, box.h / H);
    ctx.save();
    ctx.translate(box.x + (box.w - W * s) / 2, box.y + Math.max(0, box.h - H * s) / 2);
    ctx.scale(s, s);
    ctx.textBaseline = 'alphabetic';
    if (isTowers(d)) towers(fc, d, t);
    else if (isDays(d)) calendar(fc, d, t);
    else dots(fc, d, t);
    ctx.restore();
  },
};
