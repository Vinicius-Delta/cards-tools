/**
 * The immersive card: the art fills it in up to three layers (back to front: the background, the
 * props and the character), everything else is laid over, and once
 * it lands the camera goes into the picture. The card grows until it covers the screen, the layers
 * move each at its own speed, the frame and the words leave, and then all of it comes back.
 *
 * The same painter draws the card at rest, the dive inside a card shown by itself, and the dive
 * that takes the whole screen, so that one becomes the other without a jump.
 */
import { clamp01 } from '../../engine/ease';
import { drawPlaceholder } from '../blocks/image';
import { drawFramed, framedRect, framingOf, type Box } from '../framing';
import { fitText, rng, win } from '../kit';
import { frameOf, type Picture, type Still } from '../picture';
import type { FaceContext } from '../types';
import { energySeal, isEnergy, sparkle, type EnergyId } from './energy';
import { holo, kept } from './finish';
import { footFont } from './fonts';
import { bevel, down, fill, glare, INK, shape, write } from './paint';

type Ctx = CanvasRenderingContext2D;

const W = 1200;
const H = 1680;
const RADIUS = 64;
/** Where the light sits on the card. */
const LIGHT = 0.18;

/** The dive: its length, from the moment the card lands. */
export const DIVE_SECONDS = 7.4;
/** And how long the card, back at rest, is then held before the next one. */
export const DIVE_LINGER = 2;

export interface ImmersiveAttack {
  name: string;
  damage: string;
  /** Marks of the card's type and marks any type can pay, as "2+1". */
  cost: string;
  text: string;
}

export const COSTS = ['1+0', '2+0', '3+0', '1+1', '2+1', '1+2', '0+1', '0+2', '0+3', '0+0'];
export const costOf = (cost: unknown): [own: number, any: number] => {
  const [own, any] = (typeof cost === 'string' && COSTS.includes(cost) ? cost : '1+0').split('+').map(Number);
  return [own, any];
};
/** "2 Wind + 1 any", for the form. */
export function costLabel(cost: string, type: string): string {
  const [own, any] = costOf(cost);
  const parts = [own ? `${own} ${type}` : '', any ? `${any} any` : ''].filter(Boolean);
  return parts.join(' + ') || 'Free';
}

export interface ImmersiveData {
  image: string;
  imageFrame?: unknown;
  /** The character, in front of everything else. */
  cutout: string;
  cutoutFrame?: unknown;
  /** The props, between the background and the character. */
  front: string;
  frontFrame?: unknown;
  name: string;
  /** -1 or nothing leaves it off the card. */
  hp: number;
  /** One of the twelve types, or "none". */
  energy: string;
  quote: string;
  showAttack: boolean;
  attack: ImmersiveAttack;
  showStats: boolean;
  weakness: string;
  weaknessAmount: string;
  retreat: number;
  showRule: boolean;
  ruleTitle: string;
  ruleText: string;
  showStars: boolean;
  stars: string;
  showNumber: boolean;
  showCredit: boolean;
  artist: string;
}

/** The art as loaded: background, character and props; a layer without a picture is null. */
export type ImmersiveArt = [Picture | null, Picture | null, Picture | null];

/** Where the camera is: `push` 0 to 1 toward the screen, `depth` into the picture, `swayX`/`swayY` looking around. */
export interface Camera {
  push: number;
  depth: number;
  swayX: number;
  swayY: number;
}
const REST: Camera = { push: 0, depth: 0, swayX: 0, swayY: 0 };

/** The camera `t` seconds after the card landed. */
export function diveCamera(t: number): Camera {
  if (t <= 0 || t >= DIVE_SECONDS) return REST;
  return {
    push: clamp01(win(t, 1.0, 1.2) - win(t, 6.0, 1.1)),
    depth: clamp01(win(t, 1.0, 3.4) - win(t, 5.2, 1.9)),
    swayX: win(t, 1.8, 1.5) - 2 * win(t, 3.3, 1.9) + win(t, 5.2, 1.4),
    swayY: win(t, 2.0, 2.0) - win(t, 4.8, 2.0),
  };
}

/** How each layer answers the camera when there is more than one, back to front: how much it grows and how far it slides. */
const DEPTHS = [{ zoom: 0.1, pan: 0.4 }, { zoom: 0.22, pan: 1 }, { zoom: 0.3, pan: 1.4 }];
/** One picture alone only comes closer. */
const ALONE = { zoom: 0.5, pan: 0 };
const SWAY = { x: 0.03, y: -0.02 };
/** On a screen wider than the card, where the background and the props are read: the ground low. */
const WIDE_FOCUS = [0.75, 0.5];
/** The props are held this much inside the frame. */
const PROPS = 0.8;

/** The part of a transparent picture that has something in it, as fractions of it. */
const solids = new WeakMap<object, Box>();
function solidPart(img: Still): Box {
  let out = solids.get(img);
  if (out) return out;
  const w = 200;
  const h = Math.max(1, Math.round((w * img.height) / img.width));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] <= 24) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y + 1);
    }
  }
  out = x1 > x0 ? { x: x0 / w, y: y0 / h, w: (x1 - x0) / w, h: (y1 - y0) / h } : { x: 0, y: 0, w: 1, h: 1 };
  solids.set(img, out);
  return out;
}

/**
 * Where the character goes in `box`: whole inside the part of the frame that words leave free, only
 * ever smaller than it would be filling the card. Its own framing zooms and moves it from there.
 */
function characterRect(still: Still, shape: Box, box: Box, framing: unknown, wide: number): Box {
  const set = framingOf(framing);
  const full = framedRect(still.width, still.height, box, { ...set, fit: false, zoom: 1, x: 0.5, y: 0.5 });
  const framed = framedRect(still.width, still.height, box, { ...set, fit: false });
  const mix = (a: number, b: number): number => a + (b - a) * wide;
  const safe = { x: box.x + box.w * mix(0.14, 0.2), y: box.y + box.h * mix(0.12, 0.1), w: box.w * mix(0.72, 0.6), h: box.h * mix(0.45, 0.75) };
  const s = set.zoom * Math.min(full.w / still.width, safe.w / (shape.w * still.width), safe.h / (shape.h * still.height));
  const w = still.width * s;
  const h = still.height * s;
  const movedX = framed.x + framed.w / 2 - (box.x + box.w / 2);
  const movedY = framed.y + framed.h / 2 - (box.y + box.h / 2);
  return { x: safe.x + safe.w / 2 - (shape.x + shape.w / 2) * w + movedX, y: safe.y + safe.h / 2 - (shape.y + shape.h / 2) * h + movedY, w, h };
}

/** The art in `box`, seen by `cam`. Past `box` nothing shows: the caller clips. */
function paintArt(g: Ctx, box: Box, d: ImmersiveData, art: ImmersiveArt, cam: Camera, clock: number | undefined): void {
  const [ground, character, props] = art.map((p) => (p ? frameOf(p, clock) : null));
  const layers = [ground, character, props].filter(Boolean).length;
  if (!layers) {
    drawPlaceholder(g, box.x, box.y, box.w, box.h, '#ffffff', '#3b2f6b');
    return;
  }
  // without a background the others stand on a night sky
  if (!ground) fill(g, box.x, box.y, box.w, box.h, down(g, box.y, box.y + box.h, ['#12132f', '#3b2f6b', '#8a5a8f']));
  // 0 in the card's own shape, 1 on a 16:9 screen
  const wide = clamp01((box.w / box.h - W / H) / (16 / 9 - W / H));
  const read = (framing: unknown, layer: number) => {
    const set = framingOf(framing);
    return { ...set, y: clamp01(set.y + (WIDE_FOCUS[layer] - 0.5) * wide) };
  };
  // back to front
  const paint: (() => void)[] = [
    () => ground && drawFramed(g, ground, box, read(d.imageFrame, 0)),
    () => {
      if (!props) return;
      const r = framedRect(props.width, props.height, box, read(d.frontFrame, 1));
      const [mx, my] = [box.x + box.w / 2, box.y + box.h / 2];
      g.drawImage(props, mx + (r.x - mx) * PROPS, my + (r.y - my) * PROPS, r.w * PROPS, r.h * PROPS);
    },
    () => {
      if (!character) return;
      // measured on its first frame, so that a moving picture keeps one size
      const r = characterRect(character, solidPart(frameOf(art[1]!, 0)), box, d.cutoutFrame, wide);
      g.drawImage(character, r.x, r.y, r.w, r.h);
    },
  ];
  paint.forEach((draw, i) => {
    const { zoom, pan } = layers > 1 ? DEPTHS[i] : ALONE;
    const k = 1 + zoom * cam.depth;
    g.save();
    g.translate(box.x + box.w / 2 - cam.swayX * SWAY.x * pan * box.w, box.y + box.h / 2 - cam.swayY * SWAY.y * pan * box.h);
    g.scale(k, k);
    g.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
    draw();
    g.restore();
  });
}

// ---- what lies over the art ------------------------------------------------------------------------

const inter = (weight: number, italic = false) => (px: number): string => footFont(weight, px, italic);
const METAL = ['#7ee8da', '#a9a2ff', '#ff9cc9', '#ffd884', '#b7f29a'];
const num = (v: unknown, lo: number, hi: number, usual: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : usual);

/** Words with a dark edge, to read over any art; `tight` draws large ones closer together. */
function outlined(g: Ctx, value: string, x: number, y: number, font: string, o: { color?: string; align?: CanvasTextAlign; stroke?: number; tight?: boolean } = {}): number {
  g.save();
  g.font = font;
  g.letterSpacing = o.tight ? '-1.5px' : '0px';
  g.textAlign = o.align ?? 'left';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = o.stroke ?? 10;
  g.strokeStyle = 'rgba(16,10,34,0.82)';
  g.strokeText(value, x, y);
  g.fillStyle = o.color ?? '#ffffff';
  g.fillText(value, x, y);
  const w = g.measureText(value).width;
  g.restore();
  return w;
}

/** The window inside the rim: straight top and bottom, sides that swell outward. */
function windowPath(g: Ctx): void {
  const L = 150;
  const R = 1050;
  g.moveTo(L, 40);
  g.lineTo(R, 40);
  g.bezierCurveTo(R + 150, 390, R + 150, 1290, R, 1640);
  g.lineTo(L, 1640);
  g.bezierCurveTo(L - 150, 1290, L - 150, 390, L, 40);
  g.closePath();
}

function rim(g: Ctx): void {
  g.save();
  g.beginPath();
  g.roundRect(0, 0, W, H, 60);
  windowPath(g);
  g.clip('evenodd');
  const shift = LIGHT * 260;
  const silver = g.createLinearGradient(shift, 0, W + shift, H);
  ['#eef6fa', '#8fa4b4', '#f8fbff', '#5d6c7c', '#dfeef2', '#97a9ba', '#ffffff', '#6b7989', '#e6f1f6'].forEach((c, i) => silver.addColorStop(i / 8, c));
  g.fillStyle = silver;
  g.fillRect(0, 0, W, H);
  // swirl stripes that follow the window and show in the four corners
  const stripes: [number, number, string][] = [[16, 28, 'rgba(24,32,44,0.9)'], [42, 10, '#ffffff'], [62, 22, 'rgba(96,196,200,0.85)'], [90, 18, 'rgba(24,32,44,0.82)'], [112, 26, 'rgba(255,255,255,0.85)'], [146, 12, 'rgba(160,140,220,0.55)']];
  for (const [off, wide, color] of stripes) {
    g.strokeStyle = color;
    g.lineWidth = wide;
    for (const side of [1, -1]) {
      const x = 600 + side * (450 + off);
      g.beginPath();
      g.moveTo(x - side * 90, -20);
      g.bezierCurveTo(x + side * 150, 390, x + side * 150, 1290, x - side * 90, 1700);
      g.stroke();
    }
  }
  g.restore();
  // dark outer edge and the prism line around the window
  g.beginPath();
  g.roundRect(5, 5, W - 10, H - 10, 56);
  g.strokeStyle = '#3b434e';
  g.lineWidth = 10;
  g.stroke();
  g.beginPath();
  windowPath(g);
  g.strokeStyle = 'rgba(20,26,36,0.75)';
  g.lineWidth = 9;
  g.stroke();
  const prism = g.createLinearGradient(-200 + LIGHT * 420, -100, W + 200 + LIGHT * 420, H + 100);
  [...METAL, ...METAL, METAL[0]].forEach((c, i, all) => prism.addColorStop(i / (all.length - 1), c));
  g.strokeStyle = prism;
  g.lineWidth = 4;
  g.stroke();
}

/** A pale iridescent plaque for the small stats. */
function pill(g: Ctx, x: number, y: number, w: number, h: number): void {
  const gr = g.createLinearGradient(x + LIGHT * 120, y, x + w + LIGHT * 120, y + h);
  ['#e9edf2', '#c3c9d4', '#f4f6fa', '#bfe8e4', '#d9ccf2', '#f7d3e6', '#d6d9e0'].forEach((c, i) => gr.addColorStop(i / 6, c));
  fill(g, x, y, w, h, gr, 14);
  bevel(g, x, y, w, h, 14, 3);
}

const STARS = (() => {
  const r = rng(9);
  return [...Array(16)].map(() => ({ x: 90 + r() * 1020, y: (250 + r() * 720) * 1.3, s: (8 + r() * r() * 34) * 0.7, p: r() * 6.28 }));
})();

/** The foil's rays and its points of light, the same on every card; laid over the art with "screen". */
function shine(g: Ctx): void {
  holo(g, { x: 0, y: 0, w: W, h: H }, LIGHT, 0.12);
  for (const s of STARS) {
    const a = clamp01(0.4 + 0.4 * Math.sin(1.2 + s.p));
    const halo = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.s * 1.6);
    halo.addColorStop(0, `rgba(255,246,218,${0.55 * a})`);
    halo.addColorStop(1, 'rgba(255,246,218,0)');
    g.fillStyle = halo;
    g.fillRect(s.x - s.s * 2, s.y - s.s * 2, s.s * 4, s.s * 4);
    g.fillStyle = `rgba(255,246,218,${a})`;
    sparkle(g, s.x, s.y, s.s, 0.1);
    g.fill();
  }
}

/** Everything over the art that holds words or frame. What is off leaves the card, and the rest moves down to the base. */
function dress(g: Ctx, d: ImmersiveData, number: string): void {
  const attack = d.showAttack !== false ? d.attack : undefined;
  const atk = !!(attack && (attack.name || attack.damage || attack.text));
  const stats = d.showStats !== false;
  const credit = d.showCredit !== false && d.artist ? `Illus. ${d.artist}` : '';
  const stars = d.showStars !== false ? num(Number(d.stars), 1, 3, 3) : 0;
  const count = d.showNumber !== false ? number : '';
  const band = d.showRule !== false && !!(d.ruleTitle || d.ruleText);
  const foot = !!(credit || stars || count || band);

  const fitted = (value: string, weight: number, size: number, minSize: number, maxLines: number, maxW: number, italic = false): { lines: string[]; size: number } => {
    if (!value.trim()) return { lines: [], size };
    g.letterSpacing = '0px';
    return fitText(g, value, { maxW, maxLines, size, minSize, step: 1, font: inter(weight, italic) });
  };
  const body = fitted(atk ? (attack!.text ?? '') : '', 600, 52, 44, 4, 1000);
  const quote = fitted(d.quote ?? '', 500, 44, 40, 2, 1000, true);
  const pillsY = foot ? 1368 : 1520;
  const bottom = stats ? pillsY - 40 : foot ? 1418 : 1570;
  const qlh = Math.round(quote.size * 1.22);
  const blh = Math.round(body.size * 1.23);
  const quoteTop = bottom - Math.max(0, quote.lines.length - 1) * qlh;
  const textLast = quote.lines.length ? quoteTop - qlh - 26 : bottom;
  const textFirst = textLast - Math.max(0, body.lines.length - 1) * blh;
  const headY = body.lines.length ? textFirst - 114 : textLast - 24;
  const gradTop = (atk ? headY : quoteTop) - 210;
  g.fillStyle = down(g, H, gradTop, ['rgba(12,9,30,0.7)', 'rgba(12,9,30,0.46)', 'rgba(12,9,30,0)']);
  g.fillRect(0, gradTop, W, H - gradTop);
  rim(g);

  // one line on top: the badge, the name, the life and the type's seal
  g.font = inter(700, true)(28);
  const badge = Math.max(156, g.measureText('IMMERSIVE').width + 24);
  g.save();
  g.beginPath();
  g.roundRect(48, 74, badge, 52, [26, 8, 26, 8]);
  g.fillStyle = down(g, 74, 126, ['#ffffff', '#b8bfcb', '#e6e9ef']);
  g.fill();
  g.restore();
  bevel(g, 48, 74, badge, 52, 18, 3);
  write(g, 'IMMERSIVE', 48 + badge / 2, 111, inter(700, true)(28), INK, 'center');

  const type: EnergyId | null = isEnergy(d.energy) ? d.energy : null;
  const hp = typeof d.hp === 'number' && Number.isFinite(d.hp) && d.hp >= 0 ? String(Math.round(Math.min(999, d.hp))) : '';
  const hpRight = type ? 1036 : 1120;
  let right = type ? 1040 : 1130;
  if (hp) {
    const wide = outlined(g, hp, hpRight, 130, inter(700)(72), { align: 'right', tight: true });
    right = hpRight - wide - 10 - outlined(g, 'HP', hpRight - wide - 10, 128, inter(700)(32), { align: 'right', stroke: 7 });
  }
  if (type) energySeal(g, 1096, 104, 72, type);
  const nameX = 48 + badge + 20;
  g.letterSpacing = '-1.5px';
  const name = fitText(g, d.name ?? '', { maxW: right - 22 - nameX, maxLines: 1, size: 82, minSize: 40, step: 1, font: inter(700) });
  outlined(g, name.lines[0] ?? '', nameX, 130, inter(700)(name.size), { stroke: 8, tight: true });
  g.letterSpacing = '0px';

  if (atk) {
    const [own, any] = costOf(attack!.cost);
    [...Array(own).fill(type ?? 'any'), ...Array(any).fill('any')].forEach((kind: EnergyId | 'any', i) => energySeal(g, 112 + i * 66, headY - 22, 56, kind));
    g.font = inter(700)(70);
    const damage = String(attack!.damage ?? '');
    const hurt = damage ? Math.min(190, g.measureText(damage).width) : 0;
    const what = fitText(g, attack!.name ?? '', { maxW: Math.min(620, 2 * (1108 - hurt - 30 - 640)), maxLines: 1, size: 64, minSize: 36, step: 1, font: inter(700) });
    outlined(g, what.lines[0] ?? '', 640, headY, inter(700)(what.size), { align: 'center', tight: true });
    outlined(g, damage, 1108, headY + 2, inter(700)(70), { align: 'right', tight: true });
    body.lines.forEach((line, i) => outlined(g, line, 92, textFirst + i * blh, inter(600)(body.size)));
  }
  quote.lines.forEach((line, i) => outlined(g, line, 92, quoteTop + i * qlh, inter(500, true)(quote.size), { color: '#ffe9bd', stroke: 9 }));

  if (stats) {
    g.save();
    g.translate(0, pillsY - 1400);
    pill(g, 90, 1400, 490, 60);
    write(g, 'weakness', 200, 1441, inter(600)(32), INK, 'center');
    const against = isEnergy(d.weakness) ? d.weakness : null;
    if (against) energySeal(g, 370, 1430, 46, against);
    write(g, String(d.weaknessAmount ?? '').slice(0, 6) || (against ? '' : '—'), against ? 408 : 350, 1445, inter(700)(42), INK);
    pill(g, 620, 1400, 492, 60);
    write(g, 'retreat', 724, 1441, inter(600)(32), INK, 'center');
    const cost = Math.round(num(d.retreat, 0, 4, 0));
    for (let i = 0; i < cost; i++) energySeal(g, 890 + i * 54, 1430, 46, 'any');
    if (!cost) write(g, '—', 890, 1445, inter(700)(42), INK, 'center');
    g.restore();
  }

  if (credit) {
    const by = fitText(g, credit, { maxW: band ? 320 : 700, maxLines: 1, size: 28, minSize: 22, step: 1, font: inter(600, true) });
    outlined(g, by.lines[0] ?? '', 92, stars || count ? 1506 : 1560, inter(600, true)(by.size), { stroke: 6 });
  }
  for (let i = 0; i < stars; i++) {
    sparkle(g, 114 + i * 52, 1550, 28, 0.2);
    g.lineWidth = 7;
    g.lineJoin = 'round';
    g.strokeStyle = '#2a1c06';
    g.stroke();
    g.fillStyle = down(g, 1522, 1578, ['#fff6b8', '#f0b21e']);
    g.fill();
  }
  if (count) outlined(g, count, stars ? 114 + stars * 52 : 92, 1560, inter(700)(30), { stroke: 6 });

  // the slanted rule band: its title on a dark tab, the rule beside and under it
  if (band) {
    const gold = g.createLinearGradient(390 + LIGHT * 200, 1450, 1150 + LIGHT * 200, 1614);
    ['#e7b51d', '#ffe45a', '#fff6b0', '#ffd62e', '#c99408', '#ffe45a'].forEach((c, i) => gold.addColorStop(i / 5, c));
    shape(g, [[426, 1450], [1150, 1450], [1096, 1614], [372, 1614]]);
    g.fillStyle = gold;
    g.fill();
    g.strokeStyle = 'rgba(60,40,0,0.6)';
    g.lineWidth = 3;
    g.stroke();
    const title = fitText(g, d.ruleTitle ?? '', { maxW: 420, maxLines: 1, size: 30, minSize: 22, step: 1, font: inter(700, true) });
    const tab = d.ruleTitle ? Math.max(252, g.measureText(title.lines[0] ?? '').width + 48) : 0;
    if (tab) {
      shape(g, [[426, 1450], [426 + tab, 1450], [410 + tab, 1497], [410, 1497]]);
      g.fillStyle = '#16130c';
      g.fill();
      write(g, title.lines[0] ?? '', 440, 1485, inter(700, true)(title.size), '#ffe45a');
    }
    const rule = fitted(d.ruleText ?? '', 600, 36, 30, 2, 690);
    rule.lines.forEach((line, i) => write(g, line, 412 - i * 15, (tab ? 1545 : 1525) + i * 45, inter(600)(rule.size), INK));
  }
}

/** What the words of a card are made of: equal strings draw the same dress. */
const wordsKey = (d: ImmersiveData, number: string): string =>
  JSON.stringify([number, d.name, d.hp, d.energy, d.quote, d.showAttack, d.attack, d.showStats, d.weakness, d.weaknessAmount, d.retreat, d.showRule, d.ruleTitle, d.ruleText, d.showStars, d.stars, d.showNumber, d.showCredit, d.artist]);

/**
 * The whole card, filling `box` with corners of `radius`: the art seen by `cam`, and over it the
 * frame and the words, which keep their shape, grow past the edges and are gone halfway in.
 */
export function paintImmersive(g: Ctx, box: Box, radius: number, d: ImmersiveData, art: ImmersiveArt, fc: FaceContext, cam: Camera, clock?: number): void {
  g.save();
  g.beginPath();
  g.roundRect(box.x, box.y, box.w, box.h, radius);
  g.clip();
  paintArt(g, box, d, art, cam, clock);
  const alpha = clamp01(1 - cam.push * 1.8);
  if (alpha > 0) {
    const k = Math.max(box.w / W, box.h / H) * (1 + 0.12 * cam.push);
    g.translate(box.x + box.w / 2, box.y + box.h / 2);
    g.scale(k, k);
    g.translate(-W / 2, -H / 2);
    g.globalAlpha = alpha;
    g.globalCompositeOperation = 'screen';
    g.drawImage(kept('immersive shine', W, H, shine), 0, 0);
    g.globalCompositeOperation = 'source-over';
    const number = fc.bare ? '' : `${fc.index + 1}/${fc.total}`;
    g.drawImage(
      kept(`immersive ${wordsKey(d, number)}`, W, H, (q) => dress(q, d, number)),
      0,
      0,
    );
    glare(g, W, H, LIGHT, 0.1);
  }
  g.restore();
}

/** The card's face; `fc.dive` puts the camera that far into its dive, inside the card. */
export function drawImmersive(g: Ctx, fc: FaceContext, d: ImmersiveData, art: ImmersiveArt): void {
  const box = { x: 0, y: 0, w: W, h: H };
  fc.onPicture?.(box);
  paintImmersive(g, box, RADIUS, d, art, fc, fc.dive === undefined ? REST : diveCamera(fc.dive), fc.clock);
}
