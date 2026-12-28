/**
 * The V foil's sparkles: specks of our own, each a tiny facet that flashes as the light or the card
 * turns, brightest on the broad lines and faint over the words. None comes or goes at a stroke: each
 * one fades in and out.
 *
 * On screen each card keeps how lit its specks are, and they never repeat. A video or a picture reads
 * them from a table of one 5 s loop, which comes round with no seam. Our own code.
 */
import type { LiveState, ScreenSprites } from '../types';

const W = 1200;
const H = 1680;
const ANGLE = (42 * Math.PI) / 180;
const DX = Math.sin(ANGLE);
const DY = Math.cos(ANGLE);
const COUNT = 1500;
/** How strong the sparkles are. */
const STRENGTH = 0.6;
/** No speck brightens or dims faster than this, per second. */
const RISE = 1.4;
const FALL = 1.0;
const EASE = 0.22;
const COLORS = ['#e877c4', '#e0b386', '#cfe07e', '#62e0a8', '#66c8f0', '#a08cf0', '#dfe6ff'];
const WHITE = 6;
/** The side of one picture of a speck in the atlas. */
const CELL = 64;
/** The panels that carry the words: left, top, width, height. */
const PANELS = [
  [78, 78, 1044, 108],
  [78, 944, 1044, 96],
  [100, 1056, 1000, 486],
];

/** What the sparkles take of the moment the foil is drawn at. */
export interface Lit {
  x: number;
  y: number;
  k: number;
  push: number;
  hue: number;
  broad: [at: number, half: number, bright: number][];
}

const unit = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => {
  const x = unit(v);
  return x * x * (3 - 2 * x);
};
const frac = (v: number): number => v - Math.floor(v);

interface Speck {
  x: number;
  y: number;
  star: boolean;
  /** How wide its picture is on the card. */
  side: number;
  at: number;
  ax: number;
  ay: number;
  rate: number;
  white: boolean;
  quiet: number;
}

function scatter(): Speck[] {
  let s = 977;
  const r = (): number => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const out: Speck[] = [];
  while (out.length < COUNT) {
    const x = 36 + r() * (W - 72);
    const y = 36 + r() * (H - 72);
    // none past the card's rounded corners
    if (Math.hypot(Math.max(0, 96 - x, x - (W - 96)), Math.max(0, 96 - y, y - (H - 96))) > 56) continue;
    const star = r() < 0.05;
    const size = star ? 17 + 11 * r() : 4 + 5 * r() * r();
    out.push({
      x,
      y,
      star,
      side: size * (star ? 2.4 : 2.2),
      at: r(),
      ax: (r() - 0.5) * 3,
      ay: (r() - 0.5) * 3,
      rate: 0.1 + 0.2 * r(),
      white: r() < 0.35,
      quiet: PANELS.some(([a, b, w, h]) => x > a && x < a + w && y > b && y < b + h) ? 0.22 : 1,
    });
  }
  return out;
}

let scattered: Speck[] | null = null;
const specks = (): Speck[] => (scattered ??= scatter());

/** How lit a speck's facet asks to be, `turned` cycles on. */
function wanted(p: Speck, m: Lit, turned: number): number {
  const facet = Math.cos(2 * Math.PI * (p.at + p.ax * m.x + p.ay * m.y + turned));
  if (facet <= 0.6) return 0;
  const t = p.x * DX + p.y * DY;
  let onLine = 0;
  for (const [at, half, bright] of m.broad) onLine = Math.max(onLine, bright * (1 - Math.abs(t - at) / (half * 1.6)));
  const near = 1 - 0.7 * unit((Math.hypot(p.x - m.x * W, p.y - m.y * H) - 200) / 1100);
  return unit(smooth((facet - 0.6) / 0.4) * (0.4 + 0.9 * onLine) * near * p.quiet * (0.45 + 0.55 * m.k));
}

/** How lit every speck is, and in which color. */
interface State {
  lit: Float32Array;
  tint: Uint8Array;
}
const dark = (): State => ({ lit: new Float32Array(COUNT), tint: new Uint8Array(COUNT) });

/** Moves each speck's light toward what its facet catches now, `dt` seconds on. */
function twinkle(state: State, m: Lit, turnedOf: (p: Speck) => number, dt: number): void {
  const ease = 1 - Math.exp(-dt / EASE);
  const hue = m.push * 1.6 + m.hue;
  const { lit, tint } = state;
  specks().forEach((p, i) => {
    const want = wanted(p, m, turnedOf(p));
    // a speck takes its color while dark, so a lit one never changes color at a stroke
    if (lit[i] < 0.02) tint[i] = p.white ? WHITE : Math.floor(frac(p.y / 760 - hue) * 6);
    lit[i] += Math.max(-FALL * dt, Math.min(RISE * dt, (want - lit[i]) * ease));
  });
}

/** A speck in each color: a bright core with a soft edge (top row), and a star with four thin arms. */
let pictures: HTMLCanvasElement | null = null;
function atlas(): HTMLCanvasElement {
  if (pictures) return pictures;
  const canvas = document.createElement('canvas');
  canvas.width = COLORS.length * CELL;
  canvas.height = 2 * CELL;
  const g = canvas.getContext('2d')!;
  COLORS.forEach((color, column) => {
    for (const star of [false, true]) {
      g.save();
      g.translate(column * CELL, star ? CELL : 0);
      g.beginPath();
      g.rect(0, 0, CELL, CELL);
      g.clip();
      const dot = (radius: number): void => {
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, radius);
        gr.addColorStop(0, '#fff');
        gr.addColorStop(0.4, color);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, CELL, CELL);
      };
      if (star) {
        for (const [sx, sy] of [
          [1, 0.09],
          [0.09, 1],
        ]) {
          g.save();
          g.translate(32, 32);
          g.scale(sx, sy);
          g.translate(-32, -32);
          dot(32);
          g.restore();
        }
        dot(11);
      } else dot(32);
      g.restore();
    }
  });
  return (pictures = canvas);
}

/** The sparkles of one card on screen. */
function onCard(momentOf: (clock: number, live: LiveState) => { moment: Lit; now: number; turned: number }) {
  const state = dark();
  let last: number | null = null;
  return (clock: number, live: LiveState, out: Float32Array): number => {
    const { moment, now, turned } = momentOf(clock, live);
    const turnedOf = (p: Speck): number => p.rate * turned;
    const passed = last === null ? Infinity : Math.abs(now - last);
    if (passed > 1) {
      // first sight, or another part of the video: the specks as a second of watching would leave them
      state.lit.fill(0);
      for (let i = 0; i < 12; i++) twinkle(state, moment, turnedOf, 0.1);
    } else if (passed > 0) twinkle(state, moment, turnedOf, Math.min(0.25, passed));
    last = now;
    let n = 0;
    specks().forEach((p, i) => {
      const alpha = state.lit[i] * STRENGTH;
      if (alpha < 0.006) return;
      out.set([p.x, p.y, p.side, state.tint[i], p.star ? 1 : 0, alpha], n++ * 6);
    });
    return n;
  };
}

/** The sparkles as the deck's shader reads them on screen. */
export const screenSparkles = (momentOf: Parameters<typeof onCard>[0]): ScreenSprites => ({
  uniform: 'uSparkle',
  atlas,
  columns: COLORS.length,
  rows: 2,
  count: COUNT,
  make: () => onCard(momentOf),
});

/** Steps of the loop's table to a second. */
const RATE = 30;
let table: { steps: number; lit: Float32Array; tint: Uint8Array } | null = null;

/**
 * One loop of the sparkles, step by step. Each speck's facet turns once in it, so it ends where it
 * began; it is run through twice before it is written down, so the fades carry over the end too.
 */
function loopTable(seconds: number, momentAt: (clock: number) => Lit): NonNullable<typeof table> {
  if (table) return table;
  const steps = Math.round(seconds * RATE);
  const state = dark();
  const lit = new Float32Array(steps * COUNT);
  const tint = new Uint8Array(steps * COUNT);
  for (let i = 0; i < steps * 3; i++) {
    const turn = (i % steps) / steps;
    twinkle(state, momentAt(turn * seconds), () => turn, 1 / RATE);
    if (i >= steps * 2) {
      lit.set(state.lit, (i - steps * 2) * COUNT);
      tint.set(state.tint, (i - steps * 2) * COUNT);
    }
  }
  return (table = { steps, lit, tint });
}

let sheet: HTMLCanvasElement | null = null;

/** The sparkles of moment `clock` of the loop, on black at the card's size: for a video or a picture. */
export function sparklesOfLoop(clock: number, seconds: number, momentAt: (clock: number) => Lit): HTMLCanvasElement {
  const { steps, lit, tint } = loopTable(seconds, momentAt);
  if (!sheet) {
    sheet = document.createElement('canvas');
    sheet.width = W;
    sheet.height = H;
  }
  const g = sheet.getContext('2d', { willReadFrequently: true })!;
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const at = frac(clock / seconds) * steps;
  const a = Math.floor(at) % steps;
  const b = (a + 1) % steps;
  const part = at - Math.floor(at);
  const picture = atlas();
  specks().forEach((p, i) => {
    const alpha = (lit[a * COUNT + i] * (1 - part) + lit[b * COUNT + i] * part) * STRENGTH;
    if (alpha < 0.006) return;
    g.globalAlpha = unit(alpha);
    const column = tint[(part < 0.5 ? a : b) * COUNT + i];
    g.drawImage(picture, column * CELL, p.star ? CELL : 0, CELL, CELL, p.x - p.side / 2, p.y - p.side / 2, p.side, p.side);
  });
  return sheet;
}
