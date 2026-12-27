/**
 * The spell card's holographic foil. A laminate stays on the card: an iridescent film, metal flakes,
 * fine etched rays and a gloss. Over it one band of light crosses the card in a loop, then the card
 * rests. Glints light up only under the band.
 *
 * It must not slow the card's float down: how strong it is on each part of the card is painted once
 * as a mask, what holds still is baked into the card's kept layers, and the moving band alone is
 * drawn on every frame, at half the size, with the gloss.
 */
import { rng } from '../kit';
import { kept } from './finish';
import type { Tune } from './foil-tune';
import { rounded } from './paint';

type Ctx = CanvasRenderingContext2D;
export type FoilArea = { x: number; y: number; w: number; h: number; r?: number };
/** A part of the card and how strong the foil is on it; `fade` thins it out downwards instead. */
export type FoilPart = FoilArea & ({ k: number } | { fade: [from: number, to: number, by: number] });

/** The loop: the band is on the card between `from` and `to`; a picture shows it `still`, at rest. */
export const FOIL = { seconds: 5, from: 0.2, to: 3.6, still: 4.5 };
/** The same loop at the card's sweep speed. */
export const loopAt = (t: Tune): typeof FOIL => {
  const v = t.speed / 100;
  return v === 1 ? FOIL : { seconds: FOIL.seconds / v, from: FOIL.from / v, to: FOIL.to / v, still: FOIL.still / v };
};
/** Where in the loop at its own speed (as the band and the glints take it) a clock is. */
export const phaseAt = (t: Tune, clock: number | undefined): number => {
  const loop = loopAt(t);
  return ((clock ?? loop.still) % loop.seconds) * (t.speed / 100);
};

const W = 1200;
const H = 1680;
const RAINBOW = ['#ff5fa8', '#ffb347', '#f7f06a', '#63f0a5', '#52d9ff', '#8c8cff', '#e27dff'];
/** The direction the band travels in, and half its width. */
const [DX, DY] = [0.857, 0.515];
const HALF = 520;

const tint = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

type Way = [dx: number, dy: number];
const OWN_WAY: Way = [DX, DY];
const wayOf = (t: Tune): Way => (t.angle === 31 ? OWN_WAY : [Math.cos((t.angle * Math.PI) / 180), Math.sin((t.angle * Math.PI) / 180)]);

/** A gradient along the band's direction, from one distance to another. */
const along = (g: Ctx, from: number, to: number, [dx, dy]: Way = OWN_WAY): CanvasGradient => g.createLinearGradient(dx * from, dy * from, dx * to, dy * to);

/** Where the middle of the band is: wholly off the card before and after its pass. */
function bandAt(tau: number, [dx, dy]: Way, half: number): number {
  const p = Math.min(1, Math.max(0, (tau - FOIL.from) / (FOIL.to - FOIL.from)));
  const start = -(half + 20);
  const end = 2440 + (W * dx + H * dy - (W * DX + H * DY)) + (half - HALF);
  return start + (end - start) * (0.5 * p + 0.5 * (0.5 - 0.5 * Math.cos(Math.PI * p)));
}

/** Thin slanted lines over the whole card, as one shape: it is filled, not stroked line by line. */
let lines: Path2D | null = null;
function rays(): Path2D {
  if (lines) return lines;
  lines = new Path2D();
  const half = 1.83;
  for (let x = -H; x < W + 4; x += 17) {
    lines.moveTo(x - half, 0);
    lines.lineTo(x + half, 0);
    lines.lineTo(x + H * 0.7 + half, H);
    lines.lineTo(x + H * 0.7 - half, H);
    lines.closePath();
  }
  return lines;
}

/** The part of the card the band covers, as a shape. */
function strip(s: number, half: number, [dx, dy]: Way = OWN_WAY): Path2D {
  const path = new Path2D();
  const at = (d: number, side: number): [number, number] => [dx * d - dy * side, dy * d + dx * side];
  path.moveTo(...at(s - half, -3000));
  path.lineTo(...at(s + half, -3000));
  path.lineTo(...at(s + half, 3000));
  path.lineTo(...at(s - half, 3000));
  path.closePath();
  return path;
}

/** How strong the foil is, point by point, as the mask's opacity; drawn at half size. */
function maskOf(name: string, parts: FoilPart[]): HTMLCanvasElement {
  return kept(`foil mask ${name}`, W / 2, H / 2, (q) => {
    q.scale(0.5, 0.5);
    for (const part of parts) {
      rounded(q, part.x, part.y, part.w, part.h, part.r ?? 0);
      q.globalCompositeOperation = 'destination-out';
      if ('fade' in part) {
        const [from, to, by] = part.fade;
        const gr = q.createLinearGradient(0, from, 0, to);
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(1, `rgba(0,0,0,${by})`);
        q.fillStyle = gr;
        q.fill();
        continue;
      }
      // the part takes the place of what was under it
      q.fillStyle = '#000';
      q.fill();
      q.globalCompositeOperation = 'source-over';
      q.fillStyle = `rgba(0,0,0,${part.k})`;
      q.fill();
    }
  });
}

/** The rainbow's colors, drawn toward the grey of the same lightness below 100%. */
function hues(t: Tune): string[] {
  const k = Math.min(1, t.rainbow / 100);
  if (k === 1) return RAINBOW;
  return RAINBOW.map((hex) => {
    const n = parseInt(hex.slice(1), 16);
    const rgb = [n >> 16, (n >> 8) & 255, n & 255];
    const grey = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2];
    return `#${rgb.map((v) => Math.round(grey + (v - grey) * k).toString(16).padStart(2, '0')).join('')}`;
  });
}

/** The rainbow or the rays that hold still, cut to the mask. */
function stillOf(name: string, parts: FoilPart[], what: 'tint' | 'rays', t: Tune): HTMLCanvasElement {
  const colors = hues(t);
  return kept(`foil ${what} ${name} ${Math.min(100, t.rainbow)}`, W, H, (q) => {
    const gr = along(q, 0, 1900);
    for (let i = 0; i < 9; i++) gr.addColorStop(i / 8, tint(colors[i % colors.length], what === 'tint' ? 0.2 : 0.07));
    q.fillStyle = gr;
    if (what === 'tint') q.fillRect(0, 0, W, H);
    else q.fill(rays());
    q.globalCompositeOperation = 'destination-in';
    q.drawImage(maskOf(name, parts), 0, 0, W, H);
  });
}

/**
 * Bakes what holds still onto a layer of the card, within `areas`. `read`: the layer is painted once
 * and kept, so its pixels may be read back to keep the strong settings from washing it out.
 */
export function foilStill(g: Ctx, name: string, parts: FoilPart[], areas: FoilArea[], t: Tune, read: boolean): void {
  g.save();
  g.beginPath();
  for (const a of areas) g.roundRect(a.x, a.y, a.w, a.h, a.r ?? 0);
  g.clip();
  const k = Math.min(1, t.intensity / 100);
  const metal = t.glints / 100;
  g.globalAlpha = k;
  g.globalCompositeOperation = 'overlay';
  g.drawImage(stillOf(name, parts, 'tint', t), 0, 0);
  g.globalCompositeOperation = 'screen';
  g.drawImage(stillOf(name, parts, 'rays', t), 0, 0);
  // the laminate's film, on in two ways so that it shows on dark parts and light ones, and its flakes
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.72 * k;
  g.drawImage(filmOf(name, parts, t), 0, 0);
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = 0.12 * k;
  g.drawImage(filmOf(name, parts, t), 0, 0);
  g.globalAlpha = k * Math.min(1, metal);
  g.drawImage(flakesOf(name, parts, t), 0, 0);
  if (metal > 1) {
    g.globalAlpha = k * (metal - 1);
    g.drawImage(flakesOf(name, parts, t), 0, 0);
  }
  // above 100%: more color, and nothing gets whiter than the foil at its base already had it
  const strong = Math.max(0, t.intensity / 100 - 1);
  const vivid = Math.max(0, t.rainbow / 100 - 1);
  if (strong > 0 || vivid > 0) {
    const at = g.getTransform();
    const boxes = areas.map((a) => {
      const x = Math.max(0, Math.floor(a.x * at.a + at.e));
      const y = Math.max(0, Math.floor(a.y * at.d + at.f));
      return { x, y, w: Math.max(1, Math.min(g.canvas.width, Math.ceil((a.x + a.w) * at.a + at.e)) - x), h: Math.max(1, Math.min(g.canvas.height, Math.ceil((a.y + a.h) * at.d + at.f)) - y) };
    });
    const before = read ? boxes.map((b) => g.getImageData(b.x, b.y, b.w, b.h)) : [];
    g.globalCompositeOperation = 'color';
    g.globalAlpha = Math.min(1, 0.34 * (strong + vivid));
    g.drawImage(filmOf(name, parts, t), 0, 0);
    if (strong > 0) {
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = 0.6 * strong;
      g.drawImage(filmOf(name, parts, t), 0, 0);
      g.globalAlpha = strong * Math.min(1, metal);
      g.drawImage(flakesOf(name, parts, t), 0, 0);
    }
    if (read) {
      boxes.forEach((b, i) => {
        const now = g.getImageData(b.x, b.y, b.w, b.h);
        const was = before[i].data;
        for (let p = 0; p < now.data.length; p++) if (p % 4 !== 3) now.data[p] = Math.min(now.data[p], Math.max(was[p], 244));
        g.putImageData(now, b.x, b.y);
      });
    } else {
      // a moving picture is painted on every frame: only the whites are held back
      g.globalCompositeOperation = 'darken';
      g.globalAlpha = 1;
      g.fillStyle = '#f7f7f7';
      for (const a of areas) g.fillRect(a.x, a.y, a.w, a.h);
    }
  }
  g.restore();
}

/** Past this level the lights bend and never reach white. */
const KNEE = 214;

/** The card's contrast over the art under its foil: deeper shadows, no clipped whites. */
export function tone(g: Ctx, area: FoilArea, t: Tune): void {
  const c = t.contrast / 100;
  if (c === 1) return;
  const lut = Array.from({ length: 256 }, (_, v) => {
    const x = Math.max(0, (v - 128) * c + 128);
    return x <= KNEE ? x : KNEE + 30 * Math.tanh((x - KNEE) / 30);
  });
  const img = g.getImageData(area.x, area.y, area.w, area.h);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = lut[img.data[i]];
    img.data[i + 1] = lut[img.data[i + 1]];
    img.data[i + 2] = lut[img.data[i + 2]];
  }
  g.putImageData(img, area.x, area.y);
}

/** The laminate's iridescent film: many narrow bands of color along the way the light travels. */
function filmOf(name: string, parts: FoilPart[], t: Tune): HTMLCanvasElement {
  const colors = hues(t);
  return kept(`foil film ${name} ${Math.min(100, t.rainbow)}`, W, H, (q) => {
    const gr = along(q, 0, 1900);
    for (let i = 0; i <= 24; i++) gr.addColorStop(i / 24, tint(colors[i % colors.length], i % 7 === 3 ? 0.35 : 0.95));
    q.fillStyle = gr;
    q.fillRect(0, 0, W, H);
    q.globalCompositeOperation = 'destination-in';
    q.drawImage(maskOf(name, parts), 0, 0, W, H);
  });
}

/** Small diamonds of metal under the film, a few of them larger. */
function flakesOf(name: string, parts: FoilPart[], t: Tune): HTMLCanvasElement {
  const colors = hues(t);
  return kept(`foil flakes ${name} ${Math.min(100, t.rainbow)}`, W, H, (q) => {
    const r = rng(23);
    for (let i = 0; i < 3800; i++) {
      const x = r() * W;
      const y = r() * H;
      const big = r() < 0.035;
      const s = big ? 5 + r() * 6 : 1.4 + r() * 2;
      q.fillStyle = tint(r() < 0.35 ? '#ffffff' : colors[Math.floor(r() * colors.length)], big ? 0.85 : 0.4 + r() * 0.35);
      q.beginPath();
      q.moveTo(x, y - s);
      q.lineTo(x + s * 0.55, y);
      q.lineTo(x, y + s);
      q.lineTo(x - s * 0.55, y);
      q.closePath();
      q.fill();
    }
    q.globalCompositeOperation = 'destination-in';
    q.drawImage(maskOf(name, parts), 0, 0, W, H);
  });
}

/** The gloss of the laminate over the whole card, black border included: it holds still. */
export function gloss(g: Ctx, t: Tune): void {
  const layer = kept('foil gloss', W, H, (q) => {
    const stripe = (s: number, half: number, a: number): void => {
      const gr = along(q, s - half, s + half);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.5, `rgba(255,255,255,${a})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      q.fillStyle = gr;
      q.fill(strip(s, half));
    };
    stripe(520, 300, 0.17);
    stripe(760, 60, 0.13);
    stripe(1780, 200, 0.11);
    // a thread of light along the card's edge
    const rim = q.createLinearGradient(0, 0, W, H);
    rim.addColorStop(0, 'rgba(255,255,255,0.6)');
    rim.addColorStop(0.35, 'rgba(200,190,255,0.18)');
    rim.addColorStop(0.65, 'rgba(160,240,230,0.18)');
    rim.addColorStop(1, 'rgba(255,255,255,0.45)');
    q.strokeStyle = rim;
    q.lineWidth = 6;
    rounded(q, 6, 6, W - 12, H - 12, 58);
    q.stroke();
  });
  g.save();
  g.globalCompositeOperation = 'screen';
  g.globalAlpha *= Math.min(1, t.intensity / 100);
  g.drawImage(layer, 0, 0);
  g.restore();
}

let band: [HTMLCanvasElement, Ctx] | null = null;
/** The moving band at moment `tau` of the loop. Words are drawn after it. */
export function foilBand(g: Ctx, name: string, parts: FoilPart[], tau: number, t: Tune): void {
  if (tau <= FOIL.from || tau >= FOIL.to) return;
  if (!band) {
    const canvas = document.createElement('canvas');
    canvas.width = W / 2;
    canvas.height = H / 2;
    band = [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
  }
  const [canvas, q] = band;
  const way = wayOf(t);
  const half = (HALF * t.width) / 100;
  const colors = hues(t);
  const s = bandAt(tau, way, half);
  const lit = (a: number): CanvasGradient => {
    const gr = along(q, s - half, s + half, way);
    gr.addColorStop(0, tint(colors[0], 0));
    [0, 1, 3, 4, 5, 6].forEach((c, i) => {
      const p = 0.17 + i * 0.132;
      gr.addColorStop(p, tint(colors[c], a * Math.sin(Math.PI * p)));
    });
    gr.addColorStop(1, tint(colors[6], 0));
    return gr;
  };
  q.reset();
  q.scale(0.5, 0.5);
  q.save();
  q.clip(strip(s, half, way));
  q.fillStyle = lit(0.46);
  q.fillRect(0, 0, W, H);
  q.fillStyle = lit(0.85);
  q.fill(rays());
  const middle = (130 * t.width) / 100;
  const core = along(q, s - middle, s + middle, way);
  core.addColorStop(0, 'rgba(255,255,255,0)');
  core.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  q.fillStyle = core;
  q.fill(strip(s, middle, way));
  q.restore();
  q.globalCompositeOperation = 'destination-in';
  q.drawImage(maskOf(name, parts), 0, 0, W, H);
  g.save();
  g.clip(strip(s, half, way));
  g.globalCompositeOperation = 'screen';
  // over the laminate the passing light is softer, so the art does not wash out
  const k = t.intensity / 100;
  const alpha = ((k < 1 ? 0.6 * (0.4 + 0.6 * k) : 0.6 + 0.2 * (k - 1)) * t.sweep) / 100;
  g.globalAlpha = Math.min(1, alpha);
  g.drawImage(canvas, 0, 0, W, H);
  if (alpha > 0.6) {
    g.globalCompositeOperation = 'darken';
    g.globalAlpha = 1;
    g.fillStyle = '#f7f7f7';
    g.fillRect(0, 0, W, H);
  }
  g.restore();
}

const SPARKS = (() => {
  const r = rng(9);
  return Array.from({ length: 16 }, () => ({ x: 90 + r() * 1020, y: 250 + r() * 720, s: 8 + r() * r() * 34 }));
})();

/** Four-pointed stars in `area` that light only while the band is over them. */
export function glints(g: Ctx, area: FoilArea, tau: number, t: Tune): void {
  if (tau <= FOIL.from || tau >= FOIL.to || t.glints === 0) return;
  const way = wayOf(t);
  const s = bandAt(tau, way, (HALF * t.width) / 100);
  const much = t.glints / 100;
  g.save();
  g.beginPath();
  g.rect(area.x, area.y, area.w, area.h);
  g.clip();
  g.globalCompositeOperation = 'screen';
  for (const p of SPARKS) {
    const near = Math.exp(-(((p.x * way[0] + p.y * way[1] - s) / 190) ** 2));
    if (near <= 0.04) continue;
    const r = p.s * near * much;
    const halo = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.6);
    halo.addColorStop(0, tint('#fff6da', Math.min(1, 0.55 * near * much)));
    halo.addColorStop(1, tint('#fff6da', 0));
    g.fillStyle = halo;
    g.fillRect(p.x - r * 2, p.y - r * 2, r * 4, r * 4);
    const c = r * 0.1;
    g.fillStyle = tint('#fff6da', Math.min(1, near * much));
    g.beginPath();
    g.moveTo(p.x, p.y - r);
    g.quadraticCurveTo(p.x + c, p.y - c, p.x + r, p.y);
    g.quadraticCurveTo(p.x + c, p.y + c, p.x, p.y + r);
    g.quadraticCurveTo(p.x - c, p.y + c, p.x - r, p.y);
    g.quadraticCurveTo(p.x - c, p.y - c, p.x, p.y - r);
    g.fill();
  }
  g.restore();
}
