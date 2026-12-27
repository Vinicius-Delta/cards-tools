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
import { rounded } from './paint';

type Ctx = CanvasRenderingContext2D;
export type FoilArea = { x: number; y: number; w: number; h: number; r?: number };
/** A part of the card and how strong the foil is on it; `fade` thins it out downwards instead. */
export type FoilPart = FoilArea & ({ k: number } | { fade: [from: number, to: number, by: number] });

/** The loop: the band is on the card between `from` and `to`; a picture shows it `still`, at rest. */
export const FOIL = { seconds: 5, from: 0.2, to: 3.6, still: 4.5 };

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

/** A gradient along the band's direction, from one distance to another. */
const along = (g: Ctx, from: number, to: number): CanvasGradient => g.createLinearGradient(DX * from, DY * from, DX * to, DY * to);

/** Where the middle of the band is: wholly off the card before and after its pass. */
function bandAt(tau: number): number {
  const p = Math.min(1, Math.max(0, (tau - FOIL.from) / (FOIL.to - FOIL.from)));
  return -540 + 2980 * (0.5 * p + 0.5 * (0.5 - 0.5 * Math.cos(Math.PI * p)));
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
function strip(s: number, half: number): Path2D {
  const path = new Path2D();
  const at = (d: number, side: number): [number, number] => [DX * d - DY * side, DY * d + DX * side];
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

/** The rainbow or the rays that hold still, cut to the mask. */
function stillOf(name: string, parts: FoilPart[], what: 'tint' | 'rays'): HTMLCanvasElement {
  return kept(`foil ${what} ${name}`, W, H, (q) => {
    const gr = along(q, 0, 1900);
    for (let i = 0; i < 9; i++) gr.addColorStop(i / 8, tint(RAINBOW[i % RAINBOW.length], what === 'tint' ? 0.2 : 0.07));
    q.fillStyle = gr;
    if (what === 'tint') q.fillRect(0, 0, W, H);
    else q.fill(rays());
    q.globalCompositeOperation = 'destination-in';
    q.drawImage(maskOf(name, parts), 0, 0, W, H);
  });
}

/** Bakes what holds still onto a layer of the card, within `areas`. */
export function foilStill(g: Ctx, name: string, parts: FoilPart[], areas: FoilArea[]): void {
  g.save();
  g.beginPath();
  for (const a of areas) g.roundRect(a.x, a.y, a.w, a.h, a.r ?? 0);
  g.clip();
  g.globalCompositeOperation = 'overlay';
  g.drawImage(stillOf(name, parts, 'tint'), 0, 0);
  g.globalCompositeOperation = 'screen';
  g.drawImage(stillOf(name, parts, 'rays'), 0, 0);
  // the laminate's film, on in two ways so that it shows on dark parts and light ones, and its flakes
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.72;
  g.drawImage(filmOf(name, parts), 0, 0);
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = 0.12;
  g.drawImage(filmOf(name, parts), 0, 0);
  g.globalAlpha = 1;
  g.drawImage(flakesOf(name, parts), 0, 0);
  g.restore();
}

/** The laminate's iridescent film: many narrow bands of color along the way the light travels. */
function filmOf(name: string, parts: FoilPart[]): HTMLCanvasElement {
  return kept(`foil film ${name}`, W, H, (q) => {
    const gr = along(q, 0, 1900);
    for (let i = 0; i <= 24; i++) gr.addColorStop(i / 24, tint(RAINBOW[i % RAINBOW.length], i % 7 === 3 ? 0.35 : 0.95));
    q.fillStyle = gr;
    q.fillRect(0, 0, W, H);
    q.globalCompositeOperation = 'destination-in';
    q.drawImage(maskOf(name, parts), 0, 0, W, H);
  });
}

/** Small diamonds of metal under the film, a few of them larger. */
function flakesOf(name: string, parts: FoilPart[]): HTMLCanvasElement {
  return kept(`foil flakes ${name}`, W, H, (q) => {
    const r = rng(23);
    for (let i = 0; i < 3800; i++) {
      const x = r() * W;
      const y = r() * H;
      const big = r() < 0.035;
      const s = big ? 5 + r() * 6 : 1.4 + r() * 2;
      q.fillStyle = tint(r() < 0.35 ? '#ffffff' : RAINBOW[Math.floor(r() * RAINBOW.length)], big ? 0.85 : 0.4 + r() * 0.35);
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
export function gloss(g: Ctx): void {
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
  g.drawImage(layer, 0, 0);
  g.restore();
}

let band: [HTMLCanvasElement, Ctx] | null = null;
/** The moving band at moment `tau` of the loop. Words are drawn after it. */
export function foilBand(g: Ctx, name: string, parts: FoilPart[], tau: number): void {
  if (tau <= FOIL.from || tau >= FOIL.to) return;
  if (!band) {
    const canvas = document.createElement('canvas');
    canvas.width = W / 2;
    canvas.height = H / 2;
    band = [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
  }
  const [canvas, q] = band;
  const s = bandAt(tau);
  const lit = (a: number): CanvasGradient => {
    const gr = along(q, s - HALF, s + HALF);
    gr.addColorStop(0, tint(RAINBOW[0], 0));
    [0, 1, 3, 4, 5, 6].forEach((c, i) => {
      const p = 0.17 + i * 0.132;
      gr.addColorStop(p, tint(RAINBOW[c], a * Math.sin(Math.PI * p)));
    });
    gr.addColorStop(1, tint(RAINBOW[6], 0));
    return gr;
  };
  q.reset();
  q.scale(0.5, 0.5);
  q.save();
  q.clip(strip(s, HALF));
  q.fillStyle = lit(0.46);
  q.fillRect(0, 0, W, H);
  q.fillStyle = lit(0.85);
  q.fill(rays());
  const core = along(q, s - 130, s + 130);
  core.addColorStop(0, 'rgba(255,255,255,0)');
  core.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  q.fillStyle = core;
  q.fill(strip(s, 130));
  q.restore();
  q.globalCompositeOperation = 'destination-in';
  q.drawImage(maskOf(name, parts), 0, 0, W, H);
  g.save();
  g.clip(strip(s, HALF));
  g.globalCompositeOperation = 'screen';
  // over the laminate the passing light is softer, so the art does not wash out
  g.globalAlpha = 0.6;
  g.drawImage(canvas, 0, 0, W, H);
  g.restore();
}

const SPARKS = (() => {
  const r = rng(9);
  return Array.from({ length: 16 }, () => ({ x: 90 + r() * 1020, y: 250 + r() * 720, s: 8 + r() * r() * 34 }));
})();

/** Four-pointed stars in `area` that light only while the band is over them. */
export function glints(g: Ctx, area: FoilArea, tau: number): void {
  if (tau <= FOIL.from || tau >= FOIL.to) return;
  const s = bandAt(tau);
  g.save();
  g.beginPath();
  g.rect(area.x, area.y, area.w, area.h);
  g.clip();
  g.globalCompositeOperation = 'screen';
  for (const p of SPARKS) {
    const near = Math.exp(-(((p.x * DX + p.y * DY - s) / 190) ** 2));
    if (near <= 0.04) continue;
    const r = p.s * near;
    const halo = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.6);
    halo.addColorStop(0, tint('#fff6da', 0.55 * near));
    halo.addColorStop(1, tint('#fff6da', 0));
    g.fillStyle = halo;
    g.fillRect(p.x - r * 2, p.y - r * 2, r * 4, r * 4);
    const c = r * 0.1;
    g.fillStyle = tint('#fff6da', near);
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
