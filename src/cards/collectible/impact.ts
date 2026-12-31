/**
 * The impact card: a thin frame in the color of its rarity, a badge in each top corner, the figure
 * over everything and a giant name. Each rarity keeps what the one before it gained: the figure
 * leaves the frame, the card gains depth, the art moves, the name shines, the border runs and, at
 * the top, the frame is iridescent, with confetti. It arrives one rarity short and goes up to its
 * own. On the editor's screen it leans with the pointer, and from rare up its layers part.
 *
 * It is a rectangle with see-through margins: the glow, the figure and the name spill out of it.
 * What holds still is painted once and kept; only what moves is drawn on every frame.
 */
import { HIT, popAt } from '../../engine/burst';
import { NOTE_LIMIT, type Note } from '../../engine/notes';
import { drawFramed, framingOf } from '../framing';
import { rng } from '../kit';
import { Animation, frameOf, type Picture } from '../picture';
import { FONT_FAMILIES } from '../../engine/fonts';
import { mix } from './colors';
import { ember, enamel, gilt, leaf, metal, noise, orb, relief, type Material, type Rgb } from './material';
import { numeral } from './numerals';
import type { FaceContext } from '../types';

type Ctx = CanvasRenderingContext2D;

const W = 1200;
const H = 1680;
/** The window inside the frame, before the card is set in from the edges by `SET`. */
const IMP = { x: 112, y: 194, w: 976, h: 1388 };
const SET = 0.94;
const inner = (v: number, about: number): number => about + (v - about) * SET;
/** The solid part of the card, frame included, in face pixels: the rest of the face is see-through. */
export const IMPACT_BODY = {
  x: Math.round(inner(IMP.x - 20, 600)),
  y: Math.round(inner(IMP.y - 20, 840)),
  w: Math.round((IMP.w + 40) * SET),
  h: Math.round((IMP.h + 40) * SET),
  r: 38,
};

export const RARITIES: { id: string; label: string; color: string; metal: Rgb }[] = [
  { id: '1', label: 'Common', color: '#a7adb6', metal: [176, 182, 196] },
  { id: '2', label: 'Uncommon', color: '#2fdc9c', metal: [44, 222, 152] },
  { id: '3', label: 'Rare', color: '#3b93ff', metal: [62, 146, 255] },
  { id: '4', label: 'Epic', color: '#ab55f5', metal: [176, 92, 250] },
  { id: '5', label: 'Legendary', color: '#ff9b1f', metal: [255, 164, 40] },
  { id: '6', label: 'Ultra', color: '#f4313f', metal: [244, 56, 74] },
  { id: '7', label: 'Infinite', color: '#c8b6ff', metal: [206, 212, 228] },
];
export const rarityOf = (v: unknown): number => {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 7 ? n : 5;
};

/** The open-licence faces a name can be set in; the first is the card's own. */
export const NAME_FONTS = ['Erica One', 'Alegreya SC', 'Archivo', 'Bitter', 'Gloock', 'Outfit', 'Playfair Display'];

export const IMPACT_SECONDS = 2.2;
/** How far into the entrance the first note starts to draw. */
const NOTE_AT = 1.2;
/** From epic up the art moves while the card is in view; a picture of it shows the moment `still`. */
export const IMPACT_LOOP = { seconds: 8, from: 0, to: 8, still: 0.3 };
/** The pointer's hold on this card: a loose spring that goes a little past and settles, with a roll. */
export const IMPACT_LEAN = { angle: (12 * Math.PI) / 180, roll: 0.16, grow: 0.03, stiff: 110, held: 14, free: 8 };

/** The card shrinks, bursts and lands a size too big, shaking until it settles. */
export function impactMotion(t: number): { turn: number; rx: number; ry: number; dy: number; s: number } {
  const still = { turn: 0, rx: 0, ry: 0, dy: 0, s: 1 };
  if (t <= 0 || t >= IMPACT_SECONDS) return still;
  const u = Math.max(0, t - HIT);
  const shake = Math.exp(-4 * u) * Math.sin(9.7 * u) * clamp((IMPACT_SECONDS - t) / 0.4);
  return { ...still, s: t > IMPACT_SECONDS - 0.4 ? 1 + (popAt(t) - 1) * clamp((IMPACT_SECONDS - t) / 0.4) : popAt(t), rx: -0.059 * shake, ry: 0.095 * shake };
}

/** The two numbers' optional notes, at their badges' places on the face. */
export function impactNotes(d: Pick<ImpactData, 'cost' | 'power' | 'costNote' | 'powerNote'>): Note[] {
  return ([['cost', 'costNote', 196, 164, -1], ['power', 'powerNote', 1004, 180, 1]] as const).flatMap(([number, note, x, r, side]) => {
    const text = [...String(d[note] ?? '').replace(/\s+/g, ' ').trim()].slice(0, NOTE_LIMIT).join('');
    // the right one starts a moment after the left one
    return text && symbol(d[number]) !== null ? [{ text, x: inner(x, 600), y: inner(270, 840), r: r * SET, side, at: NOTE_AT + (side > 0 ? 0.2 : 0) }] : [];
  });
}

export interface ImpactData {
  name: string;
  cost: number;
  power: number;
  /** Optional words about each number, outside the card. */
  costNote?: string;
  powerNote?: string;
  rarity: string;
  nameFont: string;
  nameLook: string;
  nameColor1: string;
  nameColor2: string;
  nameOutline: string;
  image: string;
  imageFrame?: unknown;
  cutout: string;
  backdropBlur?: number;
}

// ---- what is kept ---------------------------------------------------------------------------------
const store = new Map<string, HTMLCanvasElement>();
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => store.clear());

const canvasOf = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
};

function memo(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  let found = store.get(key);
  if (found) store.delete(key);
  else found = make();
  store.set(key, found);
  if (store.size > 56) store.delete(store.keys().next().value!);
  return found;
}

/** A layer the size of the card, painted in the card's inner units (set in from the edges). */
const layer = (key: string, paint: (g: Ctx) => void): HTMLCanvasElement =>
  memo(key, () => {
    const [canvas, q] = canvasOf(W, H);
    setIn(q);
    paint(q);
    return canvas;
  });

function setIn(g: Ctx): void {
  g.translate(600, 840);
  g.scale(SET, SET);
  g.translate(-600, -840);
}

const clipWindow = (g: Ctx): void => {
  g.beginPath();
  g.roundRect(IMP.x, IMP.y, IMP.w, IMP.h, 20);
  g.clip();
};

const STAR = 48;
/** A four-pointed star with its halo, painted once for each color and stamped at any size. */
function star(g: Ctx, x: number, y: number, r: number, a: number, color = '255,246,218'): void {
  const sprite = memo(`star ${color}`, () => {
    const [canvas, q] = canvasOf(STAR * 4, STAR * 4);
    q.translate(STAR * 2, STAR * 2);
    const halo = q.createRadialGradient(0, 0, 0, 0, 0, STAR * 1.6);
    halo.addColorStop(0, `rgba(${color},0.55)`);
    halo.addColorStop(1, `rgba(${color},0)`);
    q.fillStyle = halo;
    q.fillRect(-STAR * 2, -STAR * 2, STAR * 4, STAR * 4);
    q.fillStyle = `rgb(${color})`;
    const c = STAR * 0.1;
    q.beginPath();
    q.moveTo(0, -STAR);
    q.quadraticCurveTo(c, -c, STAR, 0);
    q.quadraticCurveTo(c, c, 0, STAR);
    q.quadraticCurveTo(-c, c, -STAR, 0);
    q.quadraticCurveTo(-c, -c, 0, -STAR);
    q.fill();
    return canvas;
  });
  g.save();
  g.globalCompositeOperation = 'screen';
  g.globalAlpha *= a;
  g.drawImage(sprite, x - r * 2, y - r * 2, r * 4, r * 4);
  g.restore();
}

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const SPARKS = (() => {
  const r = rng(12);
  return Array.from({ length: 16 }, () => ({ x: 170 + r() * 860, y: 340 + r() * 860, s: 6 + r() * r() * 26, p: r() * 6.28 }));
})();

// ---- the backdrop ---------------------------------------------------------------------------------
/** The tilt a card with depth is seen at, at rest. */
const TILT = { x: 0.22, y: -0.1 };

/** The blur of the art behind the figure when none is set, out of 100; each 5 is a pixel of the card's canvas. */
export const BACKDROP_BLUR = 0;
const blurOf = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : BACKDROP_BLUR);

/** The art in the window (a burst of dusk where there is none), out of focus from rare up. */
function backdrop(g: Ctx, level: number, art: ReturnType<typeof frameOf> | null, d: ImpactData): void {
  g.save();
  clipWindow(g);
  const blur = level >= 3 ? blurOf(d.backdropBlur) / 5 : 0;
  if (level >= 3) g.filter = `blur(${blur}px) brightness(0.82)`;
  if (art) {
    // a little over the window, so that the blur has no soft edge
    const over = Math.max(16, blur * 2);
    drawFramed(g, art, { x: IMP.x - over, y: IMP.y - over, w: IMP.w + 2 * over, h: IMP.h + 2 * over }, framingOf(d.imageFrame));
  } else {
    const sky = g.createLinearGradient(0, IMP.y, 0, IMP.y + IMP.h);
    sky.addColorStop(0, '#2b1668');
    sky.addColorStop(0.42, '#8a2f9e');
    sky.addColorStop(0.68, '#e0578a');
    sky.addColorStop(1, '#2a1152');
    g.fillStyle = sky;
    g.fillRect(IMP.x, IMP.y, IMP.w, IMP.h);
  }
  g.filter = 'none';
  const floor = g.createLinearGradient(0, 1582, 0, 1000);
  floor.addColorStop(0, 'rgba(16,6,60,0.95)');
  floor.addColorStop(0.5, 'rgba(34,10,96,0.62)');
  floor.addColorStop(1, 'rgba(60,16,130,0)');
  g.fillStyle = floor;
  g.fillRect(IMP.x, 1000, IMP.w, 582);
  g.restore();
}

function light(g: Ctx): void {
  g.save();
  clipWindow(g);
  g.globalCompositeOperation = 'screen';
  const sun = g.createRadialGradient(600, 700, 20, 600, 700, 640);
  sun.addColorStop(0, 'rgba(255,252,236,0.9)');
  sun.addColorStop(0.24, 'rgba(255,196,90,0.5)');
  sun.addColorStop(0.55, 'rgba(255,50,150,0.24)');
  sun.addColorStop(1, 'rgba(90,30,200,0)');
  g.fillStyle = sun;
  g.fillRect(IMP.x, IMP.y, IMP.w, IMP.h);
  g.restore();
}

/** From epic up, colors that wander over the backdrop: once round in the loop. */
function wander(g: Ctx, c: number): void {
  const turn = (Math.PI * 2 * c) / IMPACT_LOOP.seconds;
  g.save();
  clipWindow(g);
  g.globalCompositeOperation = 'overlay';
  ['255,240,90', '60,240,255', '255,60,200'].forEach((color, i) => {
    const x = 600 + Math.cos(turn * [1, 2, 1][i] + i * 2.1) * 430;
    const y = 760 + Math.sin(turn * [1, 1, 2][i] + i) * 560;
    glow(g, x, y, 520, color, 0.6);
  });
  g.restore();
}

/** Light on the backdrop, from rare up: it slides as the card turns. */
function sheen(g: Ctx, rx: number, ry: number): void {
  g.save();
  clipWindow(g);
  g.globalCompositeOperation = 'screen';
  glow(g, 600 - ry * 4200, 620 - rx * 4200, 760, '255,255,255', 0.3);
  g.restore();
}

/** The dark toward the edges of the window. */
const depth = (): HTMLCanvasElement =>
  layer('depth', (g) => {
    clipWindow(g);
    const edge = g.createRadialGradient(600, 780, 380, 600, 840, 920);
    edge.addColorStop(0, 'rgba(8,3,24,0)');
    edge.addColorStop(1, 'rgba(8,3,24,0.72)');
    g.fillStyle = edge;
    g.fillRect(IMP.x, IMP.y, IMP.w, IMP.h);
  });

// ---- the frame ------------------------------------------------------------------------------------
/** A bevelled band of metal in the rarity's color, with its glow. */
const frame = (level: number): HTMLCanvasElement =>
  layer(`frame ${level}`, (g) => {
    const { color, metal: base } = RARITIES[level - 1];
    g.save();
    g.shadowColor = color;
    g.shadowBlur = level === 1 ? 6 : 46;
    g.beginPath();
    g.roundRect(IMP.x, IMP.y, IMP.w, IMP.h, 24);
    g.strokeStyle = mix(color, '#000000', 0.45);
    g.lineWidth = 24;
    g.stroke();
    if (level > 1) g.stroke();
    g.restore();
    const box: [number, number, number, number] = [IMP.x - 24, IMP.y - 24, IMP.w + 48, IMP.h + 48];
    const band = relief(box, 11, metal(base, 0.14), (q) => {
      q.beginPath();
      q.roundRect(IMP.x - 20, IMP.y - 20, IMP.w + 40, IMP.h + 40, 40);
      q.roundRect(IMP.x + 14, IMP.y + 14, IMP.w - 28, IMP.h - 28, 12);
      q.fill('evenodd');
    });
    g.drawImage(band, box[0], box[1]);
    g.beginPath();
    g.roundRect(IMP.x + 14, IMP.y + 14, IMP.w - 28, IMP.h - 28, 12);
    g.strokeStyle = 'rgba(8,4,16,0.75)';
    g.lineWidth = 6;
    g.stroke();
  });

/** Ultra: pulses of energy running round the border, and sparks climbing its sides. */
function pulses(g: Ctx, c: number): void {
  g.save();
  g.lineCap = 'round';
  const run = (grow: number, radius: number, dash: number[], offset: number, width: number, color: string): void => {
    g.beginPath();
    g.roundRect(IMP.x - grow, IMP.y - grow, IMP.w + 2 * grow, IMP.h + 2 * grow, radius);
    g.setLineDash(dash);
    g.lineDashOffset = offset;
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  };
  run(0, 20, [150, 470], -c * 620, 34, 'rgba(255,106,74,0.35)');
  run(0, 20, [150, 470], -c * 620, 12, '#fff3e0');
  run(24, 40, [46, 120], c * 332, 4, '#fff3e0');
  g.restore();
  for (let i = 0; i < 9; i++) {
    const u = (i / 9 + c / 8) % 1;
    star(g, i % 2 === 0 ? IMP.x : IMP.x + IMP.w, IMP.y + u * IMP.h, 26 + (i % 3) * 12, 0.9, '255,208,176');
  }
}

const glow = (g: Ctx, x: number, y: number, r: number, color: string, a: number): void => {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${color},${a})`);
  gr.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
};

/** Infinite: an iridescent band whose colors run with time and turn as the card does. */
function iridescent(g: Ctx, c: number, rx: number, ry: number): void {
  const turn = (Math.PI * 2 * c) / IMPACT_LOOP.seconds;
  const hues = ['#4ef3ff', '#8a6bff', '#ff54c8', '#ffd45a', '#63ffa6'];
  // the hues go twice round the band: half a turn in the loop shows the same colors again
  const run = g.createConicGradient(turn / 2 + ry * 9 - rx * 6, 600, 840);
  [...hues, ...hues, hues[0]].forEach((color, i, all) => run.addColorStop(i / (all.length - 1), color));
  const trace = (grow: number, r: number): void => g.roundRect(IMP.x - grow, IMP.y - grow, IMP.w + 2 * grow, IMP.h + 2 * grow, r);
  g.save();
  g.strokeStyle = run;
  for (const [width, a] of [[92, 0.14], [66, 0.22]] as const) {
    g.globalAlpha = a;
    g.lineWidth = width;
    g.beginPath();
    trace(0, 36);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.beginPath();
  trace(24, 44);
  trace(-18, 12);
  g.fillStyle = run;
  g.fill('evenodd');
  g.clip('evenodd');
  // a streak of white that crosses the band
  const at = 600 + ry * 3600 + Math.sin(turn * 2) * 260;
  const streak = g.createLinearGradient(at - 260, 0, at + 260, 900);
  streak.addColorStop(0.3, 'rgba(255,255,255,0)');
  streak.addColorStop(0.5, 'rgba(255,255,255,0.85)');
  streak.addColorStop(0.7, 'rgba(255,255,255,0)');
  g.fillStyle = streak;
  g.fillRect(0, 0, W, H);
  g.restore();
  g.save();
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  for (const [grow, r] of [[24, 44], [-18, 12]] as const) {
    g.beginPath();
    trace(grow, r);
    g.stroke();
  }
  g.restore();
}

const BITS = (() => {
  const r = rng(31);
  return Array.from({ length: 80 }, () => ({ x: -70 + r() * 1340, y: r() * 1640, s: 11 + r() * 20, p: r() * 6.28, z: 40 + r() * 300, v: 18 + r() * 55, c: ['#4ef3ff', '#ff54c8', '#ffd45a', '#63ffa6', '#fff'][Math.floor(r() * 5)] }));
})();

/** Infinite: confetti falling in front of the card, each piece once through its fall in the loop. */
function confetti(g: Ctx, c: number, off: (z: number) => [number, number]): void {
  const turn = (Math.PI * 2 * c) / IMPACT_LOOP.seconds;
  for (const b of BITS) {
    const u = (c / IMPACT_LOOP.seconds + b.p / 6.2832) % 1;
    const [x, y] = off(b.z);
    g.save();
    g.translate(b.x + x + Math.sin(turn + b.p) * 16, b.y + y + (u - 0.5) * b.v * IMPACT_LOOP.seconds);
    g.rotate(b.p + turn * 2);
    g.globalAlpha = Math.min(1, Math.sin(Math.PI * u) * 3) * (0.4 + 0.6 * Math.abs(Math.sin(turn * 3 + b.p)));
    g.fillStyle = b.c;
    g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
    g.restore();
  }
}

/** Infinite: the foil film over the window, painted at half size. */
const filmOf = (): HTMLCanvasElement =>
  memo('film', () => {
    const { film, glint } = leaf(600, 840, TILT.x * 0.45, TILT.y * 0.45, 2);
    const q = film.getContext('2d')!;
    q.globalCompositeOperation = 'screen';
    q.globalAlpha = 0.22;
    q.drawImage(glint, 0, 0);
    return film;
  });
function foilWindow(g: Ctx): void {
  g.save();
  clipWindow(g);
  g.globalCompositeOperation = 'overlay';
  g.drawImage(filmOf(), IMP.x, IMP.y, IMP.w, IMP.h);
  g.globalAlpha = 0.35;
  g.drawImage(filmOf(), IMP.x, IMP.y, IMP.w, IMP.h);
  g.restore();
}

/** Draws a part of a card-sized layer: the rest of it is empty, and not worth going over. */
const part = (g: Ctx, from: HTMLCanvasElement, x: number, y: number, w: number, h: number): void => g.drawImage(from, x, y, w, h, x, y, w, h);
/** The frame's four sides, glow included. */
function ring(g: Ctx, from: HTMLCanvasElement): void {
  part(g, from, 0, 0, W, 320);
  part(g, from, 0, 1460, W, H - 1460);
  part(g, from, 0, 320, 230, 1140);
  part(g, from, W - 230, 320, 230, 1140);
}

// ---- the figure -----------------------------------------------------------------------------------
/** Where the figure stands: whole inside the frame on a common card, bigger and over it above that. */
function figureBox(level: number, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const room = level === 1 ? { w: 880, h: 960, cy: 800 } : { w: 1120, h: 1190, cy: 750 };
  const k = Math.min(room.w / w, room.h / h);
  return { x: 600 - (w * k) / 2, y: room.cy - (h * k) / 2, w: w * k, h: h * k };
}

function drawFigure(g: Ctx, level: number, img: ReturnType<typeof frameOf>): void {
  if (level === 1) clipWindow(g);
  if (level >= 2) {
    g.shadowColor = `rgba(0,0,0,${level >= 3 ? 0.6 : 0.5})`;
    g.shadowBlur = level >= 3 ? 34 : 16;
    g.shadowOffsetY = level >= 3 ? 44 : 8;
    g.shadowOffsetX = level >= 3 ? 28 : 0;
  }
  const b = figureBox(level, img.width, img.height);
  g.drawImage(img, b.x, b.y, b.w, b.h);
}

/** Rare and up: bits flying in front of the card, out of focus. */
const debris = (): HTMLCanvasElement =>
  layer('debris', (g) => {
    const r = rng(41);
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? 1 : -1;
      const x = 600 + side * (380 + r() * 190) + TILT.x * 46;
      const y = 420 + r() * 860 + TILT.y * 30;
      const rad = 14 + r() * 30;
      g.filter = `blur(${4 + rad * 0.16}px)`;
      g.fillStyle = ['rgba(255,170,80,0.95)', 'rgba(255,255,255,0.85)', 'rgba(120,220,255,0.9)'][i % 3];
      g.beginPath();
      g.moveTo(x, y - rad);
      g.lineTo(x + rad * 0.7, y);
      g.lineTo(x, y + rad * 1.2);
      g.lineTo(x - rad * 0.5, y + rad * 0.1);
      g.closePath();
      g.fill();
    }
  });

// ---- the badges -----------------------------------------------------------------------------------
/** The liquid in a badge churns: four pictures of it, each fading into the next, four seconds round. */
const PHASES = 4;
const RADIUS = { orb: 164, ember: 180 };
const liquid = (kind: 'orb' | 'ember', r: number, i: number): HTMLCanvasElement => memo(`${kind} ${i % PHASES}`, () => (kind === 'orb' ? orb : ember)(r, (i % PHASES) * 0.45));

/** Paints the badges' liquid ahead of the first card that needs it, one picture at a time. */
export function* warmImpact(): Generator<void> {
  for (const kind of ['orb', 'ember'] as const) {
    for (let i = 0; i < PHASES; i++) {
      liquid(kind, RADIUS[kind], i);
      yield;
    }
  }
}

function badge(g: Ctx, kind: 'orb' | 'ember', x: number, y: number, r: number, clock: number | null): void {
  const at = clock === null ? 0 : (clock % PHASES) / PHASES;
  const first = Math.floor(at * PHASES);
  const part = at * PHASES - first;
  const phase = (i: number): HTMLCanvasElement => liquid(kind, r, i);
  const a = phase(first);
  g.drawImage(a, x - a.width / 2, y - a.height / 2);
  if (part > 0.02) {
    g.save();
    g.globalAlpha = part;
    const b = phase(first + 1);
    g.drawImage(b, x - b.width / 2, y - b.height / 2);
    g.restore();
  }
}

/** Both badges' numbers, painted once: their shadows are slow to draw. */
const numbers = (cost: number, power: number): HTMLCanvasElement =>
  layer(`numbers ${cost} ${power}`, (q) => {
    numeral(q, cost, 188, 270, 178, '#1b1650');
    numeral(q, power, 1004, 270, 180, '#4a1d05');
  });

/** An even glow that keeps the badge's own shape: a circle for the cost, a hexagon for the power. */
function halo(g: Ctx, kind: 'orb' | 'ember', x: number, y: number, r: number, a: number): void {
  const size = Math.ceil(r * 3);
  const made = memo(`halo ${kind}`, () => {
    const [canvas, q] = canvasOf(size, size);
    q.fillStyle = kind === 'orb' ? 'rgb(70,190,255)' : 'rgb(255,166,45)';
    for (const [grow, blur, alpha] of [[8, 22, 0.75], [3, 8, 0.9]] as const) {
      q.filter = `blur(${blur}px)`;
      q.globalAlpha = alpha;
      q.beginPath();
      if (kind === 'orb') q.arc(size / 2, size / 2, r + grow, 0, Math.PI * 2);
      else
        for (let i = 0; i < 6; i++) {
          const at = (Math.PI / 3) * i + Math.PI / 6;
          const [px, py] = [size / 2 + Math.cos(at) * (r + grow), size / 2 + Math.sin(at) * (r + grow)];
          if (i) q.lineTo(px, py);
          else q.moveTo(px, py);
        }
      q.closePath();
      q.fill();
    }
    return canvas;
  });
  g.save();
  g.globalAlpha = a;
  g.drawImage(made, x - size / 2, y - size / 2);
  g.restore();
}

/** The number on a badge, or null where none is set: its badge stays off the card. */
const symbol = (v: unknown): number | null => {
  const n = v === '' || v === null || v === undefined ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(99, Math.round(n)) : null;
};

// ---- the name -------------------------------------------------------------------------------------
interface Look {
  id: string;
  side: string;
  rim: string;
  mat: (top: number, bottom: number) => Material;
}
const rgbOf = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const HEX = /^#[0-9a-f]{6}$/i;

/** The letters of each rarity: pewter, then glazed, then gilded; or the colors picked for them. */
function lettering(level: number, second: boolean, d: ImpactData): Look {
  if (d.nameLook === 'custom') {
    const picked = second ? d.nameColor2 : d.nameColor1;
    const color = HEX.test(picked) ? picked : '#ffc94a';
    const rim = HEX.test(d.nameOutline) ? d.nameOutline : '#fff1dc';
    return { id: `c${color}${rim}`, side: mix(color, '#000000', 0.45), rim, mat: (a, b) => enamel(rgbOf(mix(color, '#ffffff', 0.55)), rgbOf(color), a, b) };
  }
  if (level === 1) return { id: 'p', side: '#4a4f5c', rim: '#c9ced9', mat: (a, b) => enamel([232, 236, 244], [128, 136, 152], a, b) };
  if (level < 5) {
    return second
      ? { id: 'r', side: '#8c1d2c', rim: '#fff1dc', mat: (a, b) => enamel([255, 214, 160], [240, 66, 44], a, b) }
      : { id: 'a', side: '#9a4a0c', rim: '#fff6dc', mat: (a, b) => enamel([255, 250, 200], [255, 160, 30], a, b) };
  }
  return second
    ? { id: 'gr', side: '#8a2410', rim: '#fff3c8', mat: (a, b) => gilt([[0, [255, 244, 226]], [0.4, [255, 158, 96]], [0.55, [176, 32, 28]], [0.66, [255, 92, 52]], [1, [255, 170, 80]]], a, b) }
    : { id: 'gg', side: '#8a5408', rim: '#fff9d8', mat: (a, b) => gilt([[0, [255, 253, 232]], [0.42, [255, 222, 90]], [0.55, [196, 108, 6]], [0.68, [255, 196, 44]], [1, [255, 236, 140]]], a, b) };
}

interface Word {
  text: string;
  y: number;
  px: number;
  second: boolean;
}

/** The name on one or two lines, split where the two come out closest in length. */
function words(name: string, font: string, g: Ctx): Word[] {
  const all = name.toUpperCase().split(/\s+/).filter(Boolean);
  if (!all.length) return [];
  let texts = all;
  if (all.length > 1) {
    const cuts = all.slice(1).map((_, i) => [all.slice(0, i + 1).join(' '), all.slice(i + 1).join(' ')]);
    texts = cuts.reduce((a, b) => (Math.abs(a[0].length - a[1].length) <= Math.abs(b[0].length - b[1].length) ? a : b));
  }
  const set = texts.length > 1 ? [{ y: 1404, px: 210, room: 920 }, { y: 1610, px: 228, room: 990 }] : [{ y: 1560, px: 250, room: 990 }];
  return texts.map((text, i) => {
    let { px } = set[i];
    g.letterSpacing = '6px';
    g.font = font.replace('#', String(px));
    while (g.measureText(text).width > set[i].room && px > 70) g.font = font.replace('#', String((px -= 2)));
    g.letterSpacing = '0px';
    return { text, y: set[i].y, px, second: i === texts.length - 1 && texts.length > 1 };
  });
}

/** A word's place: slanted and a little arched. */
function place(g: Ctx, w: Word, font: string): void {
  g.font = font.replace('#', String(w.px));
  g.letterSpacing = '6px';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.translate(600, w.y);
  g.transform(1, -0.04, -0.16, 1, 0, 0);
}

/** Extruded lettering: the name is the card's logo. */
function logo(g: Ctx, w: Word, font: string, look: Look, foiled: boolean): void {
  g.save();
  place(g, w, font);
  g.shadowColor = 'rgba(0,0,0,0.7)';
  g.shadowBlur = 30;
  g.shadowOffsetY = 20;
  g.lineWidth = 34;
  g.strokeStyle = '#140a1d';
  g.strokeText(w.text, 0, 16);
  g.shadowColor = 'transparent';
  // the side of the letters, lighter near the face
  for (let i = 18; i > 0; i -= 2) {
    g.fillStyle = mix(look.side, '#16060f', i / 18);
    g.fillText(w.text, i * 0.3, i);
  }
  g.lineWidth = 17;
  g.strokeStyle = '#170a1c';
  g.strokeText(w.text, 0, 0);
  g.lineWidth = 8;
  g.strokeStyle = look.rim;
  g.strokeText(w.text, 0, -1);
  g.restore();
  const box: [number, number, number, number] = [0, w.y - w.px * 1.05, W, w.px * 1.35];
  const write = (q: Ctx): void => {
    q.save();
    place(q, w, font);
    q.fillText(w.text, 0, 0);
    q.restore();
  };
  const face = relief(box, w.px * 0.075, look.mat(w.y - w.px * 0.78, w.y), write);
  g.drawImage(face, box[0], box[1]);
  if (!foiled) return;
  // the foil over the letters only: the color stays, a grainy reflection lies across it
  const { film, glint } = leaf(face.width >> 1, face.height >> 1, TILT.x * 0.55, TILT.y * 0.55, 2);
  for (const [what, how] of [[film, 'overlay'], [glint, 'screen']] as const) {
    const [cut, q] = canvasOf(face.width, face.height);
    q.drawImage(what, 0, 0, face.width, face.height);
    q.globalCompositeOperation = 'destination-in';
    q.drawImage(face, 0, 0);
    g.save();
    g.globalCompositeOperation = how;
    g.drawImage(cut, box[0], box[1]);
    g.restore();
  }
}

/** The part of the card the name is in; the glint is worked at half size. */
const NAMED = { y: 1060, h: H - 1060 };
let glintCanvas: [HTMLCanvasElement, Ctx] | null = null;
/** Legendary and up: a band of light crossing the letters only, every four seconds. */
function glint(g: Ctx, mask: HTMLCanvasElement, clock: number): void {
  glintCanvas ??= canvasOf(W / 2, NAMED.h / 2);
  const [canvas, q] = glintCanvas;
  q.reset();
  q.drawImage(mask, 0, NAMED.y, W, NAMED.h, 0, 0, W / 2, NAMED.h / 2);
  q.globalCompositeOperation = 'source-in';
  const at = (-200 + ((0.42 + clock / 4) % 1) * 1600) / 2;
  const top = 620 - NAMED.y / 2;
  const gr = q.createLinearGradient(at - 75, top, at + 75, top + 65);
  ['rgba(255,255,255,0)', 'rgba(150,235,255,0.3)', 'rgba(255,255,255,0.85)', 'rgba(255,180,225,0.3)', 'rgba(255,255,255,0)'].forEach((c, i) => gr.addColorStop(i / 4, c));
  q.fillStyle = gr;
  q.fillRect(0, 0, W / 2, NAMED.h / 2);
  g.drawImage(canvas, 0, NAMED.y, W, NAMED.h);
}

// ---- the card -------------------------------------------------------------------------------------
let windowCanvas: [HTMLCanvasElement, Ctx] | null = null;
interface Drawing {
  g: Ctx;
  fc: FaceContext;
  d: ImpactData;
  art: Picture | null;
  figure: Picture | null;
  t: number;
}

const warmed = new Set<string>();
let spare: [HTMLCanvasElement, Ctx] | null = null;

/** The card at local time `t`: until it bursts it stands one rarity short of its own. */
export function drawImpact(o: Drawing): void {
  const own = rarityOf(o.d.rarity);
  if (o.t >= HIT || own === 1) return paintCard(o, own);
  // the layers of its own rarity are painted ahead, so that the burst does not wait for them
  const key = JSON.stringify([own, o.d]);
  if (!warmed.has(key)) {
    warmed.add(key);
    spare ??= canvasOf(W, H);
    spare[1].reset();
    paintCard({ ...o, g: spare[1], fc: { ...o.fc, onPicture: undefined }, t: IMPACT_SECONDS }, own);
  }
  paintCard(o, own - 1);
}

function paintCard(o: Drawing, level: number): void {
  const { g, fc, d, art, figure } = o;
  const animated = level >= 4;
  const clock = animated ? (fc.clock ?? IMPACT_LOOP.still) % IMPACT_LOOP.seconds : null;
  const c = clock ?? IMPACT_LOOP.still;
  // how the pointer holds the card on screen; the file has it flat
  const rx = fc.lean?.rx ?? 0;
  const ry = fc.lean?.ry ?? 0;
  const lift = fc.lean?.lift ?? 0;
  /** How far a layer `z` off the card slides as it leans, from rare up. */
  const off = (z: number): [number, number] => (level >= 3 ? [z * Math.sin(ry), z * Math.sin(rx)] : [0, 0]);
  fc.onPicture?.({ x: inner(IMP.x, 600), y: inner(IMP.y, 840), w: IMP.w * SET, h: IMP.h * SET });
  const framing = JSON.stringify(framingOf(d.imageFrame));

  // the window: the backdrop, the light and what twinkles in it
  windowCanvas ??= canvasOf(W / 2, H / 2);
  const [win, q] = windowCanvas;
  q.reset();
  q.scale(0.5, 0.5);
  q.save();
  if (level >= 3 && lift > 0) {
    // the backdrop sinks behind the card: a little larger, so that sliding shows no edge
    const [x, y] = off(-150);
    q.translate(600 + x * SET, 840 + y * SET);
    q.scale(1 + 0.11 * lift, 1 + 0.11 * lift);
    q.translate(-600, -840);
  }
  if (art instanceof Animation) {
    setIn(q);
    backdrop(q, Math.min(level, 2), frameOf(art, fc.clock), d);
  } else q.drawImage(layer(`back ${level >= 3 ? blurOf(d.backdropBlur) : ''} ${art ? d.image : ''} ${framing}`, (k) => backdrop(k, level, art, d)), 0, 0);
  q.restore();
  q.save();
  setIn(q);
  const [lx, ly] = off(-80);
  q.translate(lx, ly);
  light(q);
  q.restore();
  q.save();
  setIn(q);
  if (animated) wander(q, c);
  if (level >= 3) sheen(q, rx, ry);
  q.restore();
  q.drawImage(depth(), 0, 0);
  q.save();
  setIn(q);
  if (animated) {
    const [x, y] = off(-60);
    for (const s of SPARKS) star(q, s.x + x, s.y + 100 + y, s.s, clamp(0.55 + 0.45 * Math.sin(Math.PI * c + s.p)));
  }
  if (level === 7) foilWindow(q);
  q.restore();
  // only the window itself goes to the card: the rest of that canvas is empty
  const view = { x: Math.floor(inner(IMP.x, 600)), y: Math.floor(inner(IMP.y, 840)), w: Math.ceil(IMP.w * SET) + 2, h: Math.ceil(IMP.h * SET) + 2 };
  g.drawImage(win, view.x / 2, view.y / 2, view.w / 2, view.h / 2, view.x, view.y, view.w, view.h);
  if (level === 1) drawCut();
  if (level === 7) {
    g.save();
    setIn(g);
    iridescent(g, c, rx, ry);
    g.restore();
  } else ring(g, frame(level));
  if (level === 6) {
    g.save();
    setIn(g);
    pulses(g, c);
    g.restore();
  }
  if (level >= 2) drawCut();
  if (level >= 3) {
    // they fly by the sides
    g.save();
    g.translate(...off(270));
    part(g, debris(), 0, 300, 340, 1100);
    part(g, debris(), W - 340, 300, 340, 1100);
    g.restore();
  }

  const cost = symbol(d.cost);
  const power = symbol(d.power);
  g.save();
  g.translate(...off(40));
  g.save();
  setIn(g);
  const beat = animated ? 0.9 + 0.1 * Math.sin((Math.PI * 2 * 3 * c) / IMPACT_LOOP.seconds) : 0.95;
  if (cost !== null) {
    halo(g, 'orb', 196, 270, RADIUS.orb, beat);
    badge(g, 'orb', 196, 270, RADIUS.orb, clock);
  }
  if (power !== null) {
    halo(g, 'ember', 1004, 270, RADIUS.ember, beat);
    badge(g, 'ember', 1004, 270, RADIUS.ember, clock);
  }
  g.restore();
  // both numbers are painted on one layer: each takes its own half of it
  const painted = numbers(cost ?? 0, power ?? 0);
  if (cost !== null) part(g, painted, 0, 0, 600, 520);
  if (power !== null) part(g, painted, 600, 0, 600, 520);
  g.restore();

  g.save();
  g.translate(...off(70));
  nameOf();
  g.restore();
  if (level === 7) {
    g.save();
    setIn(g);
    confetti(g, c, off);
    g.restore();
  }

  function nameOf(): void {
  const family = NAME_FONTS.includes(d.nameFont) ? d.nameFont : NAME_FONTS[0];
  const font = `${FONT_FAMILIES[family]?.maxWeight ?? 400} #px "${family}", Impact, sans-serif`;
  const set = words(String(d.name ?? ''), font, g);
  if (!set.length) return;
  const looks = set.map((w) => lettering(level, w.second, d));
  const key = `name ${level} ${family} ${set.map((w, i) => `${w.text}|${looks[i].id}`).join('|')}`;
  part(g, layer(key, (k) => set.forEach((w, i) => logo(k, w, font, looks[i], level === 7))), 0, NAMED.y, W, NAMED.h);
  if (level >= 5) {
    const mask = layer(`mask ${key}`, (q) => {
      q.fillStyle = '#fff';
      for (const w of set) {
        q.save();
        place(q, w, font);
        q.fillText(w.text, 0, 0);
        q.restore();
      }
    });
    glint(g, mask, c);
    g.save();
    setIn(g);
    [[250, 1270], [1010, 1340], [210, 1520]].forEach(([x, y], i) => star(g, x, y, 34, clamp(0.55 + 0.45 * Math.sin(Math.PI * c + i * 2))));
    g.restore();
  }
  }

  /** The subject alone: kept with its shadow and floating a little. */
  function drawCut(): void {
    if (!figure) return;
    const moving = figure instanceof Animation;
    const img = frameOf(figure, fc.clock);
    const sway = animated ? Math.sin((Math.PI * 2 * c) / IMPACT_LOOP.seconds) : 0;
    const shift = level >= 3 ? (TILT.x + 0.5 * sway) * 30 : 0;
    const bob = animated ? Math.sin((Math.PI * 2 * c) / 4) * 9 : 0;
    const [x, y] = off(135);
    g.save();
    g.translate(shift + x, bob + y);
    if (moving) {
      setIn(g);
      drawFigure(g, level, img);
    } else {
      // the figure's own box, with room for its shadow
      const b = figureBox(level, img.width, img.height);
      const x = Math.max(0, Math.floor(inner(b.x - 60, 600)));
      const y = Math.max(0, Math.floor(inner(b.y - 60, 840)));
      const w = Math.min(W - x, Math.ceil((b.w + 180) * SET));
      const h = Math.min(H - y, Math.ceil((b.h + 200) * SET));
      part(g, layer(`figure ${level} ${d.cutout}`, (q) => drawFigure(q, level, img)), x, y, w, h);
    }
    g.restore();
  }
}
