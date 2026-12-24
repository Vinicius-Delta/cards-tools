/**
 * Numbers shown as something to look at: a field of 100 dots that light up (a proportion), two
 * towers of blocks (before and after), a month where the days something took fall away until the
 * days it takes now are left, a funnel of dots (two to five stages of the same people), or a receipt
 * of steps that closes up over the ones that went. Two more compare a before and a now: a race that
 * takes as long as the numbers say, and a square that shrinks to its new area. Each is drawn in a
 * 1000 wide space and scaled to its area, except the curve: a run of 3 to 6 values as a glowing line,
 * drawn in card pixels down to just above the footer.
 */
import { contrast, fromOklch, mix, toOklch } from '../../project/color';
import { clamp01, easeInOutCubic, easeOutCubic, ellipsize, roundRect, win, wrapLines } from '../kit';
import type { FaceContext, Field } from '../types';
import type { LargeBlock } from './types';

const W = 1000;
const H = 850;
const MAX_TOWER = 12;
/** Four weeks: what the calendar can show. */
const MONTH = 28;
/** The chart's words are set a step larger than the card's own scale. */
const TEXT = 1.1;
const MIN_STAGES = 2;
const MAX_STAGES = 5;

interface Stage {
  label: string;
  value: number;
}

/** The funnel a new chart starts with. */
const STAGES: Stage[] = [
  { label: 'visited', value: 1000 },
  { label: 'signed up', value: 400 },
  { label: 'paid', value: 120 },
];

const larger = (fc: FaceContext): FaceContext => ({
  ...fc,
  type: { ...fc.type, body: (weight, px) => fc.type.body(weight, px * TEXT), display: (weight, px) => fc.type.display(weight, px * TEXT) },
});

/** The words under a number, on a second line when one is not enough. Returns the height that line adds. */
function caption(fc: FaceContext, text: string, x: number, y: number, maxW: number, size: number): number {
  const { ctx, type } = fc;
  ctx.font = type.body(500, size);
  const lines = wrapLines(ctx, text, maxW);
  const step = size * TEXT * 1.2;
  if (lines.length > 1) ctx.fillText(ellipsize(ctx, lines.slice(1).join(' '), maxW), x, y + step);
  ctx.fillText(ellipsize(ctx, lines[0] ?? '', maxW), x, y);
  return lines.length > 1 ? step : 0;
}

/** The theme's own color, lightened or darkened until it stands clear of the card. */
export function accentOf({ theme }: Pick<FaceContext, 'theme'>): string {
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

/**
 * The baseline for words of size `px` under the big `number` just set (baseline `y`, the context
 * still in its font): `usual`, or lower when the number's figures reach down into them.
 */
function under(fc: FaceContext, number: string, y: number, px: number, usual: number): number {
  return Math.max(usual, y + fc.ctx.measureText(number).actualBoundingBoxDescent + px * 0.75 + 18);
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
  const line = under(fc, `${percent}%`, 160, 42 * type.k, 232);
  ctx.fillStyle = theme.muted;
  const extra = caption(fc, d.dotsLabel, W / 2, line, W, 42 * type.k);
  // the field gives up the room a second line takes, and what the sentence moved down
  const top = 270 + extra + (line - 232);
  const step = Math.min(56, (H - top) / 10);
  const x0 = W / 2 - step * 4.5;
  const off = mix(theme.top, theme.ink, 0.13);
  for (let i = 0; i < 100; i++) {
    const x = x0 + (i % 10) * step;
    const y = top + step / 2 + Math.floor(i / 10) * step;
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
    [xs[0], before, mix(theme.top, theme.ink, 0.42), word(d.towerBeforeName, 'Before'), 0.3],
    [xs[1], after, accentOf(fc), word(d.towerAfterName, 'After'), 0.75],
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
    const nameY = under(fc, fmt(value, decimalsOf(value)), base + 110, 40 * type.k, base + 176);
    ctx.fillStyle = theme.muted;
    ctx.font = type.body(500, 40 * type.k);
    ctx.fillText(name, x, nameY);
  }
  const change = changeLabel(before, after);
  const k = easeOutCubic(win(t, 2.1, 0.5));
  if (k <= 0) return;
  const x = above ? xs[before <= after ? 0 : 1] : W / 2;
  const y = above ? 190 : 110;
  ctx.globalAlpha = k;
  ctx.textAlign = 'center';
  let unitY = y + (above ? 62 : 52);
  if (change) {
    ctx.fillStyle = theme.ink;
    sized(fc, change, a * 2.8, above ? 170 : 120, (s) => type.display(400, s));
    ctx.fillText(change, x, y + (1 - k) * 30);
    unitY = under(fc, change, y, 34 * type.k, y + (above ? 92 : 78));
  }
  ctx.fillStyle = theme.muted;
  caption(fc, d.towerUnit, x, unitY, above ? a * 3.6 : W, 34 * type.k);
  ctx.globalAlpha = 1;
}

const wholeDays = (n: number): number => Math.max(0, Math.round(n));
/** What was typed for a word the card says by itself, or the word it says when nothing was. */
const word = (typed: unknown, usual: string): string => (typeof typed === 'string' && typed.trim() ? typed.trim() : usual);

function calendar(fc: FaceContext, d: any, t: number): void {
  const { ctx, theme, type } = fc;
  const days = (n: number): string => `${n} ${n === 1 ? word(d.dayWord, 'day') : word(d.daysWord, 'days')}`;
  // the words say what was typed; the month only has room for so many squares
  const typed = { before: wholeDays(d.daysBefore), now: wholeDays(d.daysNow) };
  const before = Math.min(MONTH, typed.before);
  const after = Math.min(MONTH, typed.now);
  const taken = Math.max(before, after);
  const accent = accentOf(fc);
  const off = mix(theme.top, theme.ink, 0.1);
  const used = mix(theme.top, theme.ink, 0.42);
  const gap = 16;
  ctx.textAlign = 'center';
  ctx.font = type.body(500, 38 * type.k);
  // a second line of words moves the month down, into smaller squares
  const extra = wrapLines(ctx, d.daysLabel, W).length > 1 ? 38 * type.k * TEXT * 1.2 : 0;
  const y0 = 256 + extra;
  const size = Math.min(108, (736 - y0 - 3 * gap) / 4);
  const x0 = W / 2 - (7 * size + 6 * gap) / 2;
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
  const line = under(fc, days(typed.now), 132, 38 * type.k, 222);
  ctx.fillStyle = theme.muted;
  caption(fc, d.daysLabel, W / 2, line, W, 38 * type.k);
  const k = easeOutCubic(win(t, 2.2, 0.4));
  if (k <= 0 || typed.before === typed.now) return;
  ctx.globalAlpha = k;
  ctx.fillText(`${word(d.daysWas, 'it used to take')} ${typed.before}`, W / 2, 804);
  ctx.globalAlpha = 1;
}

const dot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.fill();
};

function say(fc: FaceContext, text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign, alpha = 1): void {
  if (alpha <= 0) return;
  const { ctx } = fc;
  ctx.save();
  ctx.globalAlpha *= clamp01(alpha);
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Dots across the widest level of the funnel. */
const FUNNEL_WIDE = 8;

/** The share of the first stage that reaches the last, as words: "12%". */
export function funnelShare(first: number, last: number): string {
  if (!(first > 0) || last < 0) return '';
  const pct = (last / first) * 100;
  return pct > 0 && pct < 1 ? '<1%' : `${Math.round(pct)}%`;
}

/** By number of stages: the rows each stays level for, and the rows of slope down to the next. */
const SHAPES: Record<number, { level: number[]; slope: number[] }> = {
  1: { level: [10], slope: [] },
  2: { level: [3, 3], slope: [4] },
  3: { level: [3, 2, 2], slope: [2, 1] },
  4: { level: [2, 2, 2, 2], slope: [1, 1, 1] },
  5: { level: [2, 2, 2, 2, 2], slope: [1, 1, 1, 1] },
};

/** How many dots wide each row of the funnel is: a level stretch for each stage, joined by drops. */
export function funnelRows(values: number[]): number[] {
  const shape = SHAPES[Math.min(MAX_STAGES, values.length)];
  if (!shape) return [];
  const first = values[0];
  // whatever reaches a stage shows at least one dot, and no stage is wider than the first
  const wide = (v: number): number => (first > 0 && v > 0 ? Math.max(1, Math.min(FUNNEL_WIDE, Math.round((v / first) * FUNNEL_WIDE))) : 0);
  const widths = shape.level.map((_, i) => wide(values[i]));
  return shape.level.flatMap((level, i) => {
    const slope = shape.slope[i] ?? 0;
    return [
      ...Array<number>(level).fill(widths[i]),
      ...Array.from({ length: slope }, (_, k) => Math.round(widths[i] + ((widths[i + 1] - widths[i]) * (k + 1)) / (slope + 1))),
    ];
  });
}

function funnel(fc: FaceContext, d: any, t: number): void {
  const { ctx, theme, type } = fc;
  const stages: Stage[] = (d.funnelStages as Stage[]).slice(0, MAX_STAGES).map((s) => ({ value: Math.max(0, s.value), label: String(s.label) }));
  if (!stages.length) return;
  const count = stages.length;
  const shape = SHAPES[count];
  const rows = funnelRows(stages.map((s) => s.value));
  const accent = accentOf(fc);
  const gray = mix(theme.top, theme.ink, 0.36);
  // more stages take more rows, in the same height
  const step = Math.min(60, 540 / (rows.length - 1));
  const unit = step / 60;
  const cx = 340;
  const y0 = 50;
  const delay = 1.35 / (rows.length - 1);
  rows.forEach((n, r) => {
    const color = r >= rows.length - shape.level[count - 1] && count > 1 ? accent : gray;
    const left = cx - ((n - 1) * step) / 2;
    for (let i = 0; i < n; i++) {
      const p = win(t, 0.2 + r * delay + (((i * 3) % 5) / 5) * 0.1, 0.35);
      if (p <= 0) continue;
      ctx.globalAlpha = clamp01(p * 2);
      dot(ctx, left + i * step, y0 + r * step - (1 - land(p)) * 70, 23 * unit, color);
      ctx.globalAlpha = 1;
    }
  });
  /** The row each stage begins on. */
  const starts = shape.level.reduce<number[]>((out, _, i) => [...out, i ? out[i - 1] + shape.level[i - 1] + shape.slope[i - 1] : 0], []);
  // the ones who stop drift out of the funnel at each drop
  shape.slope.forEach((_, i) => {
    const r = starts[i] + shape.level[i];
    const p = win(t, 0.25 + r * delay, 0.7);
    if (p <= 0 || p >= 1 || stages[i].value <= stages[i + 1].value) return;
    for (const side of [-1, 1])
      for (let k = 0; k < 2; k++) {
        ctx.globalAlpha = 1 - p;
        dot(ctx, cx + side * ((rows[r] * step) / 2 + 34 + easeOutCubic(p) * (60 + k * 40)), y0 + (r + k - 0.5) * step + p * p * 80, 15 * unit, gray);
        ctx.globalAlpha = 1;
      }
  });
  // up to three stages, the numbers are large and a long name takes a second line
  const roomy = count <= 3;
  const x = cx + 4 * step + 120;
  stages.forEach(({ value, label }, i) => {
    const row = count === 3 ? [1, 5.3, 8.4][i] : starts[i] + (shape.level[i] - 1) / 2;
    const start = count === 3 ? [0.35, 1.1, 1.75][i] : 0.35 + (i * 1.4) / Math.max(1, count - 1);
    const a = easeOutCubic(win(t, start, 0.3));
    const y = y0 + row * step;
    const num = fmt(value, decimalsOf(value));
    const last = i === count - 1;
    ctx.save();
    sized(fc, num, W - x, roomy ? 76 : 58, (s) => type.display(400, s));
    const font = ctx.font;
    ctx.restore();
    say(fc, num, x, y + 8, font, theme.ink, 'left', a);
    ctx.font = type.body(last ? 600 : 500, (roomy ? 36 : 30) * type.k);
    const lines = roomy ? wrapLines(ctx, label, W - x) : [label];
    const second = lines.length > 2 ? `${lines[1]} ${lines.slice(2).join(' ')}` : lines[1];
    [lines[0], second].forEach((text, n) => {
      if (text) say(fc, ellipsize(ctx, text, W - x), x, y + (roomy ? 58 : 48) + n * 42 * type.k, ctx.font, last ? theme.ink : theme.muted, 'left', a);
    });
  });
  const share = count > 1 ? funnelShare(stages[0].value, stages[count - 1].value) : '';
  if (!share) return;
  const k = easeOutCubic(win(t, 2.2, 0.45));
  const line = `${share} ${d.funnelResult}`.trim();
  sized(fc, line, W, 150, (s) => type.display(400, s));
  say(fc, line, cx, 790 + (1 - k) * 30, ctx.font, theme.ink, 'center', k);
}

/** Up to this many steps fit on the receipt at a size that reads. */
const MAX_STEPS = 12;

export interface Step {
  name: string;
  /** Still part of the flow. */
  stays: boolean;
}

/** The steps that have a name, as the receipt lists them. */
const stepsIn = (items: unknown): Step[] =>
  (Array.isArray(items) ? (items as Step[]) : [])
    .map((s) => ({ name: String(s.name).trim(), stays: s.stays }))
    .filter((s) => s.name)
    .slice(0, MAX_STEPS);

/** The receipt as it used to be typed, one step a line; a line that starts with a dash is a step that went away. */
export function stepsOf(text: string): Step[] {
  return String(text)
    .split('\n')
    .map((line) => {
      const gone = /^\s*[-–—]/.test(line);
      return { name: line.replace(/^\s*[-–—]?\s*/, '').trim(), stays: !gone };
    })
    .filter((s) => s.name)
    .slice(0, MAX_STEPS);
}

/** The steps as a receipt: the ones that went are crossed out and the paper closes up. */
function receipt(fc: FaceContext, d: any, t: number): void {
  const { ctx, theme, type } = fc;
  const steps = stepsIn(d.receiptItems);
  if (!steps.length) return;
  const before = steps.length;
  const after = steps.filter((s) => s.stays).length;
  const cut = before - after;
  const accent = accentOf(fc);
  const x = 140;
  const w = 720;
  const top = 20;
  const head = 36;
  const foot = 128;
  // the rows share the height there is, and the ones that stay grow into what the others leave
  const space = H - top - head - foot - 18;
  const row = Math.min(92, space / before);
  const grown = cut ? Math.max(row, Math.min(116, space / Math.max(1, after))) : row;
  const base = Math.min(54, row * 0.68);
  const big = cut ? Math.min(66, grown * 0.6) : base;
  const strike = win(t, 1.25, 0.5);
  const fold = cut ? easeInOutCubic(win(t, 1.85, 0.7)) : 0;
  const heightOf = (s: Step): number => (s.stays ? row + (grown - row) * fold : row * (1 - fold));
  const bottom = top + head + steps.reduce((sum, s) => sum + heightOf(s), 0) + foot;
  const paper = (end: number): void => {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + w, top);
    ctx.lineTo(x + w, end);
    for (let i = 20; i >= 0; i--) ctx.lineTo(x + (w / 20) * i, end + (i % 2 ? 18 : 0));
    ctx.closePath();
  };
  const whole = top + head + before * row + foot;
  // whether enough paper goes for its old outline, and the words in it, to be seen
  const room = whole - (top + head + after * grown + foot) > 100;
  // where the paper used to end
  if (fold > 0 && room) {
    ctx.save();
    ctx.globalAlpha = fold;
    ctx.strokeStyle = mix(theme.top, theme.ink, 0.3);
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 12]);
    paper(whole);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = toOklch(theme.top).l < 0.5 ? mix(theme.top, theme.ink, 0.09) : mix(theme.top, '#ffffff', 0.75);
  paper(bottom);
  ctx.fill();
  ctx.restore();
  let y = top + head;
  let kept = 0;
  steps.forEach((s, i) => {
    const h = heightOf(s);
    if (s.stays) kept++;
    const alpha = easeOutCubic(win(t, 0.15 + (i * 0.9) / before, 0.25)) * (s.stays ? 1 : clamp01(1 - fold * 1.8));
    const size = s.stays ? base + (big - base) * fold : base;
    const line = y + h / 2 + size * 0.35;
    y += h;
    if (alpha <= 0.01) return;
    const left = x + 140;
    say(fc, String(s.stays && fold > 0.5 ? kept : i + 1), x + 74, line, type.body(600, size), s.stays && fold > 0 ? accent : theme.muted, 'center', alpha);
    // a long name is set smaller before any of it is cut
    const font = (px: number): string => type.body(s.stays ? 600 : 500, px);
    ctx.font = font(size);
    const over = ctx.measureText(s.name).width / (w - 180);
    if (over > 1) ctx.font = font(Math.max(size * 0.72, size / over));
    const name = ellipsize(ctx, s.name, w - 180);
    const length = ctx.measureText(name).width;
    say(fc, name, left, line, ctx.font, !s.stays && strike > 0 ? theme.muted : theme.ink, 'left', alpha);
    if (!s.stays && strike > 0) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = theme.muted;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(left - 8, line - size * 0.3);
      ctx.lineTo(left - 8 + (length + 16) * strike, line - size * 0.3);
      ctx.stroke();
      ctx.restore();
    }
  });
  ctx.save();
  ctx.strokeStyle = mix(theme.top, theme.ink, 0.25);
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(x + 44, y + 24);
  ctx.lineTo(x + w - 44, y + 24);
  ctx.stroke();
  ctx.restore();
  const shown = easeOutCubic(win(t, 1.0, 0.3));
  // the old length is written where the paper was, or beside the label when there is no room there
  const stepsWord = word(d.receiptWord, 'Steps');
  const was = word(d.receiptWas, 'was');
  say(fc, stepsWord, x + 48, y + 100, type.body(500, 46), theme.muted, 'left', shown);
  if (cut && !room) say(fc, `${was} ${before}`, x + 70 + wordWidth(fc, stepsWord, type.body(500, 46)), y + 100, type.body(500, 40), theme.muted, 'left', win(t, 2.4, 0.3) * fold);
  say(fc, String(Math.round(before - cut * fold)), x + w - 56, y + 104, type.display(400, 92), theme.ink, 'right', shown);
  if (cut && room) say(fc, `${was} ${before} ${stepsWord.toLowerCase()}`, x + w / 2, whole - 40, type.body(500, 44), theme.muted, 'center', win(t, 2.4, 0.3) * fold);
}

function wordWidth(fc: FaceContext, text: string, font: string): number {
  fc.ctx.font = font;
  return fc.ctx.measureText(text).width;
}

/** The longest a race runs: numbers above this keep their proportion but not their seconds. */
const RACE_MAX = 5;
const RACE_START = 0.5;

interface Race {
  before: number;
  now: number;
  unit: string;
  label: string;
}
interface Shrink {
  before: number;
  after: number;
  unit: string;
  label: string;
}

/** Seconds the slower of the two takes to cross. */
export const raceSeconds = (before: number, now: number): number => Math.min(RACE_MAX, Math.max(0, before, now));

/** A value with its unit, written with as many decimals as `full` has. */
const withUnit = (value: number, full: number, unit: string): string => `${fmt(value, decimalsOf(full))} ${unit}`.trim();

/** The sentence under a race or a shrink, on up to two lines at the foot of the chart. */
function legend(fc: FaceContext, text: string, alpha: number): void {
  if (alpha <= 0 || !text) return;
  const { ctx, theme, type } = fc;
  const size = 42 * type.k;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.muted;
  ctx.font = type.body(500, size);
  const two = wrapLines(ctx, text, W - 60).length > 1;
  caption(fc, text, W / 2, two ? 752 : 776, W - 60, size);
  ctx.restore();
}

function race(fc: FaceContext, d: any, t: number): void {
  const { ctx, theme, type } = fc;
  const { before, now, unit, label } = d.race as Race;
  const slow = Math.max(0, before, now);
  const full = raceSeconds(before, now);
  const share = (v: number): number => (slow > 0 ? Math.max(0, v) / slow : 0);
  const gray = mix(theme.top, theme.ink, 0.42);
  const accent = accentOf(fc);
  const x0 = 44;
  const x1 = 940;
  const a = easeOutCubic(win(t, 0.05, 0.35));
  const beforeName = word(d.raceBeforeName, 'Before');
  const nowName = word(d.raceNowName, 'Now');
  const lanes: [string, number, string, number][] = [
    [beforeName, Math.max(0, before), gray, 150],
    [nowName, Math.max(0, now), accent, 430],
  ];
  for (const [name, value, color, y] of lanes) {
    const p = clamp01((t - RACE_START) / Math.max(1e-6, share(value) * full));
    const strong = color === accent ? theme.ink : theme.muted;
    ctx.font = type.body(500, 40 * type.k);
    const taken = 10 + ctx.measureText(name).width + 40;
    say(fc, name, 10, y, ctx.font, strong, 'left', a);
    ctx.save();
    sized(fc, withUnit(value, value, unit), x1 + 40 - taken, 108, (s) => type.display(400, s));
    const font = ctx.font;
    ctx.restore();
    say(fc, withUnit(value * p, value, unit), x1 + 40, y + 4, font, strong, 'right', a);
    const ty = y + 96;
    ctx.save();
    ctx.globalAlpha = a;
    for (let x = x0; x <= x1; x += 40) dot(ctx, x, ty, 4.5, mix(theme.top, theme.ink, 0.2));
    ctx.fillStyle = mix(theme.top, theme.ink, 0.3);
    ctx.fillRect(x1 - 3, ty - 60, 6, 120);
    const at = x0 + (x1 - x0) * p;
    // a trail while it moves
    if (p > 0 && p < 1) {
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineWidth = 14;
      ctx.globalAlpha = a * 0.3;
      ctx.beginPath();
      ctx.moveTo(Math.max(x0, at - 110), ty);
      ctx.lineTo(at, ty);
      ctx.stroke();
      ctx.globalAlpha = a;
    }
    dot(ctx, at, ty, 38, color);
    ctx.restore();
  }
  // where the slower one was when the faster one arrived
  const fast = Math.max(0, Math.min(before, now));
  const k = easeOutCubic(win(t, RACE_START + share(fast) * full, 0.35));
  if (k > 0 && fast < slow) {
    const x = x0 + (x1 - x0) * share(fast);
    const lane = before > now ? 246 : 526;
    ctx.save();
    ctx.globalAlpha = k;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(x, lane, 38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const note = word(d.raceNote, `here when ${before > now ? nowName : beforeName} finished`);
    ctx.font = type.body(500, 36 * type.k);
    const half = ctx.measureText(note).width / 2;
    say(fc, note, Math.max(10 + half, Math.min(W - half, x)), lane + 90, ctx.font, theme.muted, 'center', k);
  }
  legend(fc, label, easeOutCubic(win(t, RACE_START + full, 0.45)));
}

/** A square of the old size that shrinks (or grows) until its area stands for the new one. */
function shrink(fc: FaceContext, d: any, t: number): void {
  const { ctx, theme, type } = fc;
  const { unit, label, ...values } = d.shrink as Shrink;
  const before = Math.max(0, values.before);
  const after = Math.max(0, values.after);
  const max = Math.max(before, after);
  if (!(max > 0)) return legend(fc, label, 1);
  const S = 620;
  const x0 = 190;
  const base = 670;
  const from = S * Math.sqrt(before / max);
  // anything above zero stays visible
  const to = after > 0 ? Math.max(24, S * Math.sqrt(after / max)) : 0;
  const accent = accentOf(fc);
  const p = easeInOutCubic(win(t, 1.0, 1.1));
  const enter = easeOutCubic(win(t, 0.1, 0.5));
  const side = from + (to - from) * p;
  const square = (size: number): void => roundRect(ctx, x0, base - size, size, size, Math.min(36, size / 2));
  ctx.save();
  ctx.globalAlpha = enter;
  ctx.fillStyle = accent;
  square(side);
  ctx.fill();
  ctx.restore();
  // the old size stays marked: around the square that shrank, inside the one that grew
  if (p > 0 && before > 0 && before !== after) {
    ctx.save();
    ctx.globalAlpha = clamp01(p * 3);
    ctx.strokeStyle = before > after ? mix(theme.top, theme.ink, 0.42) : theme.top;
    ctx.lineWidth = 5;
    ctx.setLineDash([22, 16]);
    square(from);
    ctx.stroke();
    ctx.restore();
  }
  const fit = (text: string, maxW: number): string => {
    ctx.save();
    sized(fc, text, maxW, 136, (s) => type.display(400, s));
    const font = ctx.font;
    ctx.restore();
    return font;
  };
  const old = withUnit(before, before, unit);
  const next = withUnit(after, after, unit);
  // the old value leaves with the old square; the new one arrives once the square has made room
  if (from > 200) say(fc, old, x0 + from / 2, base - from / 2 + 50, fit(old, from - 60), theme.top, 'center', enter * (1 - clamp01((t - 1.0) / 0.3)));
  const shown = easeOutCubic(win(t, 1.9, 0.35));
  const beside = x0 + S - 26 - (x0 + to + 34);
  const rise = (1 - shown) * 18;
  // beside the new square while there is room, else inside it
  if (beside >= 220) say(fc, next, x0 + to + 34, base - 30 + rise, fit(next, beside), theme.ink, 'left', shown);
  else say(fc, next, x0 + to / 2, base - to / 2 + 50 + rise, fit(next, to - 60), theme.top, 'center', shown);
  if (before !== after) {
    const was = `${word(d.shrinkWas, 'was')} ${old}`;
    const k = easeOutCubic(win(t, 2.0, 0.35));
    const font = type.body(500, 40 * type.k);
    // under the line of the outline, or above it when the new square reaches up there
    if (before > after && to < S - 110) say(fc, was, x0 + S - 30, base - S + 72, font, theme.muted, 'right', k);
    else say(fc, was, x0 + S, base - S - 18, font, theme.muted, 'right', k);
  }
  legend(fc, label, easeOutCubic(win(t, 2.4, 0.45)));
}

/**
 * The box the curve's card-pixel drawing is laid out for. A box much shorter (a long headline in the
 * upright format) sets the words beside the change instead of under it, so they stay large enough.
 */
const CURVE_H = 880;
const CURVE_SHORT_H = 640;
const MIN_POINTS = 3;
const MAX_POINTS = 6;

interface Point {
  label: string;
  value: number;
}

const rgba = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

/** A value as its pill shows it: money signs go first, short units stick to the number. */
export function pointLabel(value: number, unit: string): string {
  const n = value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const u = unit.trim();
  if (/^(R\$|US\$|[$€£¥])$/.test(u)) return u + n;
  return !u ? n : /^(%|[kKMB×x])$/.test(u) ? n + u : `${n} ${u}`;
}

/** A smooth line through the points that never dips or peaks where the numbers do not. */
export function monotone(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length;
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const m = ys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  d.forEach((slope, i) => {
    if (slope === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      return;
    }
    const a = m[i] / slope;
    const b = m[i + 1] / slope;
    const r = Math.hypot(a, b);
    if (r > 3) {
      m[i] = (3 * a * slope) / r;
      m[i + 1] = (3 * b * slope) / r;
    }
  });
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const u = clamp01((x - xs[i]) / h);
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * ys[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * ys[i + 1] + (u3 - u2) * h * m[i + 1];
  };
}

/** Which points say their value: where the story is (start, the sharpest turn, end); all of three. */
export function toldPoints(values: number[]): number[] {
  const n = values.length;
  if (n <= 3) return values.map((_, i) => i);
  let turn = -1;
  let depth = 0;
  for (let i = 1; i < n - 1; i++) {
    const a = values[i] - values[i - 1];
    const b = values[i] - values[i + 1];
    if (a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > depth) {
      turn = i;
      depth = Math.min(Math.abs(a), Math.abs(b));
    }
  }
  return [0, turn, n - 1].filter((i) => i >= 0);
}

let areaLayer: HTMLCanvasElement | null = null;

/**
 * A run of values as one glowing line: the change from first to last in large figures, a sphere that
 * travels to the last point, and the names of the points along the foot. It is drawn in card pixels
 * rather than the 1000 wide space, so it fills its column down to just above the footer.
 */
function curve(fc: FaceContext, d: any, t: number, box: { x: number; y: number; w: number; h: number }): void {
  const { ctx, theme, type } = fc;
  const pts: Point[] = (d.curvePoints as Point[]).slice(0, MAX_POINTS).map((p) => ({ label: String(p.label), value: Math.max(0, p.value) }));
  const n = pts.length;
  if (n < 2) return;
  // beside the headline it keeps clear of the middle of the card
  const inset = fc.w > fc.h ? 84 : 0;
  const short = box.h < 760;
  const s = Math.min(1, box.h / (short ? CURVE_SHORT_H : CURVE_H));
  const wide = (box.w - inset) / s;
  const high = box.h / s;
  const accent = accentOf(fc);
  const o = toOklch(accent);
  const dark = toOklch(theme.top).l < 0.5;
  const unit = String(d.curveUnit ?? '');
  const v = pts.map((p) => p.value);
  const first = v[0];
  const last = v[n - 1];
  const run = easeInOutCubic(win(t, 0.3, 1.7));
  ctx.save();
  ctx.translate(box.x + inset, box.y);
  ctx.scale(s, s);
  ctx.textBaseline = 'alphabetic';

  // the change, which counts along with the line
  const final = changeLabel(first, last);
  let head = final || pointLabel(last, unit);
  if (final.endsWith('×')) {
    const ratio = last / first;
    head = `${fmt(1 + (ratio - 1) * run, ratio >= 10 || Number.isInteger(ratio) ? 0 : 1)}×`;
  } else if (final) {
    const pct = Math.round((last / first - 1) * 100 * run);
    head = `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`;
  }
  const k = easeOutCubic(win(t, 0.15, 0.45));
  ctx.save();
  ctx.globalAlpha = k;
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.ink;
  ctx.letterSpacing = '-6px';
  const headY = short ? 140 : 200;
  sized(fc, final || pointLabel(last, unit), short ? wide * 0.5 : wide, short ? 180 : 250, (px) => type.display(400, px));
  ctx.fillText(head, -8, headY + (1 - k) * 30);
  const headW = ctx.measureText(final || pointLabel(last, unit)).width;
  ctx.letterSpacing = '0px';
  ctx.fillStyle = theme.muted;
  ctx.font = type.body(500, short ? 40 : 46);
  // under the change, or beside it in a short box
  const textX = short ? headW + 32 : 0;
  const room = wide - textX - 80;
  const all = wrapLines(ctx, String(d.curveLabel ?? ''), room).filter(Boolean);
  const lines = all.length > 2 ? [all[0], ellipsize(ctx, all.slice(1).join(' '), room)] : all;
  const lead = short ? 50 : 56;
  const textY = short ? headY - (lines.length > 1 ? lead : 0) : 278;
  lines.forEach((line, i) => ctx.fillText(line, textX, textY + i * lead));
  if (first !== last && lines.length) {
    // an arrow after the words, up or down with the numbers
    const up = last > first;
    const x = textX + ctx.measureText(lines[lines.length - 1]).width + 24;
    const y = textY + (lines.length - 1) * lead;
    const size = 30;
    const [y0, y1] = up ? [y, y - size] : [y - size, y];
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x + size, y1);
    ctx.moveTo(x + size - 22, y1);
    ctx.lineTo(x + size, y1);
    ctx.lineTo(x + size, y1 + (up ? 22 : -22));
    ctx.stroke();
  }
  ctx.restore();

  const x0 = 42;
  const x1 = wide - 58;
  const space = (x1 - x0) / (n - 1);
  const xs = v.map((_, i) => x0 + i * space);
  // room above for the words and the last value, below for a value and the names
  const top = short ? 310 : 458 + (lines.length > 1 ? 40 : 0);
  const bottom = high - 165;
  const hi = Math.max(...v);
  const lo = Math.min(...v);
  const floor = Math.max(0, lo - (hi - lo) * 0.25);
  const ys = v.map((q) => (hi === lo ? (top + bottom) / 2 : bottom - ((q - floor) / (hi - floor)) * (bottom - top)));
  const f = monotone(xs, ys);
  const xr = x0 + (x1 - x0) * run;
  const path = (c: CanvasRenderingContext2D): void => {
    c.beginPath();
    for (let x = x0; x < xr; x += 3) c.lineTo(x, f(x));
    c.lineTo(xr, f(xr));
  };

  // the area under the line, gone before it reaches the names and soft at both sides
  if (run > 0) {
    areaLayer ??= document.createElement('canvas');
    areaLayer.width = ctx.canvas.width;
    areaLayer.height = ctx.canvas.height;
    const c = areaLayer.getContext('2d')!;
    c.setTransform(ctx.getTransform());
    const foot = high - 34;
    path(c);
    c.lineTo(xr, foot);
    c.lineTo(x0, foot);
    c.closePath();
    const g = c.createLinearGradient(0, top, 0, foot);
    g.addColorStop(0, rgba(accent, dark ? 0.5 : 0.36));
    g.addColorStop(0.55, rgba(accent, dark ? 0.16 : 0.13));
    g.addColorStop(1, rgba(accent, 0));
    c.fillStyle = g;
    c.fill();
    c.globalCompositeOperation = 'destination-in';
    const len = Math.max(1, xr - x0);
    const fadeIn = Math.min(0.45, 170 / len);
    const m = c.createLinearGradient(x0, 0, x0 + len, 0);
    m.addColorStop(0, 'rgba(0,0,0,0)');
    m.addColorStop(fadeIn, 'rgba(0,0,0,1)');
    m.addColorStop(Math.max(fadeIn, 1 - 130 / len), 'rgba(0,0,0,1)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = m;
    c.fillRect(x0 - 10, 0, len + 20, high);
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(areaLayer, 0, 0);
    ctx.restore();
  }

  // the line: a wide bloom, a near glow, then a crisp core that brightens toward the end
  if (run > 0) {
    const tip = dark ? fromOklch(0.86, o.c * 0.6, o.h) : fromOklch(Math.max(0.2, o.l - 0.08), o.c * 1.15, o.h);
    const stroke = (width: number, alpha: number, blur: number, shadow: number, end: string): void => {
      ctx.save();
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, rgba(accent, alpha * 0.3));
      g.addColorStop(0.55, rgba(accent, alpha));
      g.addColorStop(1, rgba(end, alpha));
      ctx.strokeStyle = g;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (blur) {
        ctx.shadowColor = rgba(accent, shadow);
        ctx.shadowBlur = blur * s;
      }
      path(ctx);
      ctx.stroke();
      ctx.restore();
    };
    stroke(26, dark ? 0.1 : 0.07, 80, dark ? 1 : 0.55, accent);
    stroke(12, dark ? 0.55 : 0.35, 30, dark ? 1 : 0.6, accent);
    stroke(9, 1, 0, 0, tip);
  }

  const passed = (i: number): number => (run <= 0 ? 0 : clamp01((xr - xs[i]) / 40 + 1));
  for (let i = 0; i < n - 1; i++) {
    const p = passed(i);
    if (p <= 0) continue;
    ctx.beginPath();
    ctx.arc(xs[i], ys[i], Math.max(0, 11 * land(p)), 0, Math.PI * 2);
    ctx.fillStyle = theme.top;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = accent;
    ctx.stroke();
  }

  // the sphere: a halo, a shadow under it, the body and a highlight
  const show = win(t, 0.25, 0.2);
  if (show > 0) {
    const sx = xr;
    const sy = f(xr);
    const r = 38 * show;
    const lit = 1 + 0.35 * Math.sin(Math.PI * win(t, 2.0, 0.7));
    const halo = ctx.createRadialGradient(sx, sy, r * 0.5, sx, sy, 130 * lit);
    halo.addColorStop(0, rgba(accent, dark ? 0.62 : 0.38));
    halo.addColorStop(0.4, rgba(accent, dark ? 0.2 : 0.13));
    halo.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sx, sy, 130 * lit, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.shadowColor = dark ? 'rgba(0,0,0,0.55)' : rgba(fromOklch(0.35, o.c, o.h), 0.4);
    ctx.shadowBlur = 30 * s;
    ctx.shadowOffsetY = 16 * s;
    const ball = ctx.createRadialGradient(sx - r * 0.3, sy - r * 0.4, r * 0.05, sx, sy, r * 1.05);
    ball.addColorStop(0, fromOklch(0.99, o.c * 0.05, o.h));
    ball.addColorStop(0.45, fromOklch(0.86, o.c * 0.55, o.h));
    ball.addColorStop(0.85, fromOklch(Math.min(0.75, o.l + 0.05), o.c, o.h));
    ball.addColorStop(1, fromOklch(Math.max(0.2, o.l - 0.05), o.c, o.h));
    ctx.fillStyle = ball;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(sx - r * 0.3, sy - r * 0.46, r * 0.26, r * 0.15, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const i of toldPoints(v)) {
    const a = passed(i);
    if (a <= 0) continue;
    const isLast = i === n - 1;
    const text = pointLabel(v[i], unit);
    const size = isLast ? 50 : 40;
    ctx.font = type.body(isLast ? 700 : 600, size);
    const pw = ctx.measureText(text).width + (isLast ? 56 : 44);
    const ph = isLast ? 88 : 68;
    const gap = isLast ? 104 : 66;
    // a value sits on the side the line does not take; on a slope, above and to the lower side
    const through = i > 0 && !isLast && (v[i] - v[i - 1]) * (v[i] - v[i + 1]) < 0;
    let above: boolean;
    let cx = xs[i];
    if (i === 0) above = v[1] <= v[0];
    else if (isLast) above = v[n - 2] <= v[i];
    else if (through) {
      above = true;
      cx = v[i + 1] > v[i] ? xs[i] - pw / 2 + 20 : xs[i] + pw / 2 - 20;
    } else above = v[i] > v[i - 1];
    cx = Math.max(pw / 2 - 8, Math.min(wide - pw / 2, cx));
    const cy = ys[i] + (above ? -gap : gap);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(cx, cy + (1 - land(a)) * (above ? 24 : -24));
    roundRect(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
    ctx.shadowColor = isLast ? rgba(accent, dark ? 0.85 : 0.5) : 'rgba(0,0,0,0.18)';
    ctx.shadowBlur = (isLast ? 36 : 24) * s;
    ctx.shadowOffsetY = (isLast ? 0 : 8) * s;
    ctx.fillStyle = isLast ? accent : dark ? mix(theme.top, theme.ink, 0.13) : mix(theme.top, '#ffffff', 0.85);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.textAlign = 'center';
    ctx.fillStyle = isLast ? theme.top : theme.ink;
    ctx.fillText(text, 0, size * 0.35);
    ctx.restore();
  }

  // the names along the foot, above the footer's line, at the largest size that keeps them apart
  let size = 34;
  const widest = (): number => {
    ctx.font = type.body(700, size);
    return Math.max(...pts.map((p) => ctx.measureText(p.label).width));
  };
  while (size > 26 && widest() > space - 20) size--;
  pts.forEach((p, i) => {
    const isLast = i === n - 1;
    ctx.textAlign = 'center';
    ctx.fillStyle = isLast && passed(i) >= 1 ? theme.ink : theme.muted;
    ctx.font = type.body(isLast ? 700 : 500, size);
    ctx.fillText(ellipsize(ctx, p.label, space - 16), xs[i], high);
  });
  ctx.restore();
}

const isTowers = (d: Record<string, unknown>): boolean => d.chartView === 'towers';
const isFunnel = (d: Record<string, unknown>): boolean => d.chartView === 'funnel';
const isReceipt = (d: Record<string, unknown>): boolean => d.chartView === 'receipt';
const isDays = (d: Record<string, unknown>): boolean => d.chartView === 'calendar';
const isRace = (d: Record<string, unknown>): boolean => d.chartView === 'race';
const isShrink = (d: Record<string, unknown>): boolean => d.chartView === 'shrink';
const isCurve = (d: Record<string, unknown>): boolean => d.chartView === 'curve';
const isDots = (d: Record<string, unknown>): boolean => !isTowers(d) && !isDays(d) && !isFunnel(d) && !isReceipt(d) && !isRace(d) && !isShrink(d) && !isCurve(d);

/** A before and a now, side by side, with their unit and the sentence that goes under the chart. */
const pair = (key: string, label: string, second: { key: string; label: string }, showIf: (d: Record<string, unknown>) => boolean): Field => ({
  key,
  label,
  kind: 'group',
  columns: '1fr 1fr 1fr',
  fields: [
    { key: 'before', label: 'Before', kind: 'number', min: 0 },
    { ...second, kind: 'number', min: 0 },
    { key: 'unit', label: 'Unit', kind: 'text' },
    { key: 'label', label: 'What it means', kind: 'multiline' },
  ],
  hint: 'Shows under the chart, up to 2 lines.',
  showIf,
});

const funnelStages: Field = {
  key: 'funnelStages',
  label: 'Funnel steps',
  kind: 'list',
  item: {
    key: 'stage',
    label: 'Step',
    kind: 'group',
    fields: [
      { key: 'label', label: 'Who they are', kind: 'text' },
      { key: 'value', label: 'People', kind: 'number', min: 0 },
    ],
  },
  itemLabel: 'Step',
  min: MIN_STAGES,
  max: MAX_STAGES,
  columns: '1fr 72px',
  plain: true,
  showIf: isFunnel,
};

const receiptItems: Field = {
  key: 'receiptItems',
  label: 'Receipt steps',
  kind: 'list',
  item: {
    key: 'item',
    label: 'Step',
    kind: 'group',
    fields: [
      { key: 'stays', label: 'Stays', kind: 'check', on: true },
      { key: 'name', label: 'Step', kind: 'text' },
    ],
  },
  itemLabel: 'Step',
  max: MAX_STEPS,
  columns: '34px 1fr',
  plain: true,
  showIf: isReceipt,
  hint: `Unchecked steps show crossed out. Up to ${MAX_STEPS}.`,
};

const curvePoints: Field = {
  key: 'curvePoints',
  label: 'Curve points',
  kind: 'list',
  item: {
    key: 'point',
    label: 'Point',
    kind: 'group',
    fields: [
      { key: 'label', label: 'Point', kind: 'text' },
      { key: 'value', label: 'Value', kind: 'number', min: 0 },
    ],
  },
  itemLabel: 'Point',
  min: MIN_POINTS,
  max: MAX_POINTS,
  hideFull: true,
  columns: '1fr 88px',
  plain: true,
  showIf: isCurve,
};

/** A chart saved when the funnel had three set stages and the receipt was one box of text. */
export function migrateChart(data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...data };
  const old = ['funnelFirst', 'funnelMiddle', 'funnelLast'];
  if (!('funnelStages' in out) && old.some((k) => k in out)) out.funnelStages = old.map((k, i) => ({ ...STAGES[i], ...(out[k] as object | undefined) }));
  if (!('receiptItems' in out) && typeof out.receiptSteps === 'string') out.receiptItems = stepsOf(out.receiptSteps).map(({ name, stays }) => ({ stays, name }));
  for (const k of [...old, 'receiptSteps']) delete out[k];
  return out;
}

export const chart: LargeBlock = {
  kind: 'chart',
  label: 'Chart',
  large: true,
  fields: [
    { key: 'chartView', label: 'View', kind: 'select', options: ['dots', 'towers', 'calendar', 'funnel', 'receipt', 'race', 'shrink', 'curve'], optionLabels: ['Dots', 'Towers', 'Calendar', 'Funnel', 'Receipt', 'Race', 'Shrink', 'Curve'], pictures: true },
    { key: 'dotsValue', label: 'Value', kind: 'number', min: 0, showIf: isDots },
    { key: 'dotsTotal', label: 'Out of', kind: 'number', min: 1, showIf: isDots },
    { key: 'dotsLabel', label: 'What it means', kind: 'text', showIf: isDots },
    { key: 'towerBefore', label: 'Before', kind: 'number', min: 0, showIf: isTowers },
    { key: 'towerAfter', label: 'After', kind: 'number', min: 0, showIf: isTowers },
    { key: 'towerUnit', label: 'Unit', kind: 'text', showIf: isTowers },
    { key: 'towerBeforeName', label: 'Before label', kind: 'text', placeholder: 'Before', showIf: isTowers },
    { key: 'towerAfterName', label: 'After label', kind: 'text', placeholder: 'After', showIf: isTowers },
    { key: 'daysBefore', label: 'Days before', kind: 'number', min: 0, max: MONTH, showIf: isDays },
    { key: 'daysNow', label: 'Days now', kind: 'number', min: 0, max: MONTH, showIf: isDays, hint: `Up to ${MONTH} days fit.` },
    { key: 'daysLabel', label: 'What it means', kind: 'text', showIf: isDays },
    { key: 'dayWord', label: 'One day', kind: 'text', placeholder: 'day', showIf: isDays },
    { key: 'daysWord', label: 'Several days', kind: 'text', placeholder: 'days', showIf: isDays },
    { key: 'daysWas', label: 'Before line', kind: 'text', placeholder: 'it used to take', showIf: isDays },
    funnelStages,
    { key: 'funnelResult', label: 'They…', kind: 'text', showIf: isFunnel, hint: `${MIN_STAGES} to ${MAX_STAGES} steps.` },
    receiptItems,
    { key: 'receiptWord', label: 'Count label', kind: 'text', placeholder: 'Steps', showIf: isReceipt },
    { key: 'receiptWas', label: 'Old count word', kind: 'text', placeholder: 'was', showIf: isReceipt },
    pair('race', 'Race', { key: 'now', label: 'Now' }, isRace),
    { key: 'raceBeforeName', label: 'Before label', kind: 'text', placeholder: 'Before', showIf: isRace },
    { key: 'raceNowName', label: 'Now label', kind: 'text', placeholder: 'Now', showIf: isRace },
    { key: 'raceNote', label: 'Finish note', kind: 'text', placeholder: 'here when Now finished', showIf: isRace },
    pair('shrink', 'Shrink', { key: 'after', label: 'After' }, isShrink),
    { key: 'shrinkWas', label: 'Old size word', kind: 'text', placeholder: 'was', showIf: isShrink },
    curvePoints,
    { key: 'curveUnit', label: 'Unit', kind: 'text', placeholder: '$, %, k…', showIf: isCurve },
    {
      key: 'curveLabel',
      label: 'What it means',
      kind: 'multiline',
      showIf: isCurve,
      hint: (d) => (Array.isArray(d.curvePoints) && d.curvePoints.length >= MAX_POINTS ? `${MAX_POINTS} points, the most that fit.` : `${MIN_POINTS} to ${MAX_POINTS} points, oldest first.`),
    },
  ],
  defaults: { chartView: 'dots', dotsValue: 73, dotsTotal: 100, dotsLabel: 'of teams ship every week', towerBefore: 12, towerAfter: 48, towerUnit: 'deploys a week', daysBefore: 14, daysNow: 2, daysLabel: 'to ship a change',
    funnelStages: STAGES,
    funnelResult: 'pay',
    race: { before: 4.8, now: 1.2, unit: 's', label: 'Buyers see the pay button before they think of leaving' },
    shrink: { before: 84, after: 12, unit: 'MB', label: 'Seven times smaller, so it installs even on weak data' },
    curvePoints: [
      { label: 'March', value: 1200 },
      { label: 'April', value: 1850 },
      { label: 'May', value: 3100 },
    ],
    curveUnit: '',
    curveLabel: 'more signups a month',
    receiptItems: stepsOf('Cart\n- Account\n- Email code\nAddress\n- Shipping\n- Coupon\nPayment\n- Review\n- Confirm').map(({ name, stays }) => ({ stays, name })) },
  // a race is watched to its end, and the sentence comes after it
  duration: (d) => (isRace(d) ? Math.max(3, raceSeconds((d.race as Race).before, (d.race as Race).now) + 1.2) : 3),
  top: (d, landscape) => (landscape || d.title === '' ? 170 : 520),
  draw(fc, d, _prep, t, box) {
    const { ctx } = fc;
    if (isCurve(d)) return curve(fc, d, t, box);
    const s = Math.min(1, box.w / W, box.h / H);
    ctx.save();
    ctx.translate(box.x + (box.w - W * s) / 2, box.y + Math.max(0, box.h - H * s) / 2);
    ctx.scale(s, s);
    ctx.textBaseline = 'alphabetic';
    const view = isTowers(d) ? towers : isDays(d) ? calendar : isFunnel(d) ? funnel : isReceipt(d) ? receipt : isRace(d) ? race : isShrink(d) ? shrink : dots;
    view(larger(fc), d, t);
    ctx.restore();
  },
};
