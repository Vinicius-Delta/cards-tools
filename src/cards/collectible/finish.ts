/**
 * The creature card's surfaces: the printed field in the type's color, the raised silver border and
 * the foil one of the top finish. What does not move with the card is drawn once and kept.
 */
import { rng } from '../kit';
import { alpha, mix, rgb } from './colors';
import { bevel, down, edge, fill, isLight } from './paint';

type Ctx = CanvasRenderingContext2D;
type Box = { x: number; y: number; w: number; h: number };

/** The default border, smooth silver. */
export const SILVER = '#cfd4da';

function layer(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  // a face is drawn in memory, to be read back: a layer on the graphics card would be fetched from it on every frame
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

const layers = new Map<string, HTMLCanvasElement>();
// words drawn before their font arrived are drawn again
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => layers.clear());
/**
 * A part of the card that does not move, drawn once for what `key` says it holds and kept: blurred
 * shadows and the field's grain are too slow to draw on every frame.
 */
export function kept(key: string, w: number, h: number, paint: (g: Ctx) => void): HTMLCanvasElement {
  let canvas = layers.get(key);
  if (canvas) layers.delete(key);
  else {
    let g: Ctx;
    [canvas, g] = layer(w, h);
    paint(g);
    if (layers.size >= 24) layers.delete(layers.keys().next().value!);
  }
  // the last used stays longest
  layers.set(key, canvas);
  return canvas;
}

/** A shadow under whatever is drawn next: it stands `dy` above the card. */
export function cast(g: Ctx, blur: number, dy: number, strength = 0.45): void {
  g.shadowColor = `rgba(20,12,6,${strength})`;
  g.shadowBlur = blur;
  g.shadowOffsetX = dy * 0.4;
  g.shadowOffsetY = dy;
}

/** A ridge round the card: light on one face, shade on the other. */
export function ridge(g: Ctx, w: number, h: number, inset: number, r: number, width: number, raised: boolean): void {
  bevel(g, inset, inset, w - inset * 2, h - inset * 2, r, width, raised);
}

const FOIL_HUES = ['#ff9ec4', '#ffd98a', '#b9f39a', '#8fe9e4', '#9fbcff', '#d9a8ff'];
/** A rainbow across the card that slides with the tilt. */
export function prism(g: Ctx, w: number, h: number, lx: number): CanvasGradient {
  const gr = g.createLinearGradient(-300 + lx * 600, 0, w + 300 + lx * 600, h);
  for (let i = 0; i < 17; i++) gr.addColorStop(i / 16, FOIL_HUES[i % FOIL_HUES.length]);
  return gr;
}

let silverGrain: HTMLCanvasElement | null = null;
function grain(w: number, h: number): HTMLCanvasElement {
  if (silverGrain) return silverGrain;
  const [canvas, g] = layer(w, h);
  const r = rng(17);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.4)' : 'rgba(40,48,60,0.07)';
    g.fillRect(r() * w, r() * h, 2, 2);
  }
  return (silverGrain = canvas);
}

/** The border: smooth silver, a picked color, or an embossed foil. */
export function contour(g: Ctx, w: number, h: number, color: string, foil: boolean, lx: number): void {
  if (foil) {
    fill(g, 0, 0, w, h, prism(g, w, h, lx));
    g.lineWidth = 5;
    for (let x = -h; x < w + h; x += 19) {
      for (const [d, style] of [[0, 'rgba(255,255,255,0.75)'], [5, 'rgba(60,40,90,0.3)']] as const) {
        g.beginPath();
        g.moveTo(x + d, 0);
        g.lineTo(x + d + h * 0.62, h);
        g.strokeStyle = style;
        g.stroke();
      }
    }
  } else if (color === SILVER) {
    const sheen = g.createLinearGradient(lx * 300, 0, w + lx * 300, h);
    for (const [at, stop] of [[0, '#ffffff'], [0.2, '#dfe3e8'], [0.38, '#fbfcfd'], [0.6, '#ccd2d9'], [0.8, '#f4f6f8'], [1, '#c3c9d1']] as const) sheen.addColorStop(at, stop);
    fill(g, 0, 0, w, h, sheen);
    g.drawImage(grain(w, h), 0, 0);
  } else edge(g, w, h, color);
  ridge(g, w, h, 4, 60, 8, true);
  if (foil) {
    ridge(g, w, h, 20, 50, 5, false);
    ridge(g, w, h, 30, 44, 5, true);
  }
}

/** The printed field: saturated color, soft mottling, two bands of light and a fine grain. */
export function field(g: Ctx, box: Box, tone: string, foil: boolean): void {
  g.save();
  g.translate(box.x, box.y);
  printField(g, { x: 0, y: 0, w: box.w, h: box.h }, tone, foil);
  g.restore();
}

function printField(g: Ctx, A: Box, tone: string, raised: boolean): void {
  const channels = rgb(tone);
  // a grey field is lit with white, not with yellow and red
  const grey = Math.max(...channels) - Math.min(...channels) < 50;
  const glow = (hex: string): string => (grey ? '#ffffff' : hex);
  g.fillStyle = down(g, A.y, A.y + A.h, [mix(tone, glow('#ffd24a'), 0.3), mix(tone, '#ffffff', 0.06), mix(tone, grey ? '#000000' : '#c22a00', 0.04)]);
  g.fillRect(A.x, A.y, A.w, A.h);
  const r = rng(11);
  const spot = (x: number, y: number, from: number, rad: number, color: string, strength: number): void => {
    const gr = g.createRadialGradient(x, y, from, x, y, rad);
    gr.addColorStop(0, alpha(color, strength));
    gr.addColorStop(1, alpha(color, 0));
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  for (let i = 0; i < 150; i++) {
    const x = A.x + r() * A.w;
    const y = A.y + r() * A.h;
    const rad = 24 + r() * 130;
    const dark = r() < 0.4;
    spot(x, y, 0, rad, dark ? mix(tone, '#000000', 0.3) : mix(tone, '#fff6a8', 0.75), dark ? 0.2 : 0.34);
  }
  // small soft cells: the mottled grain of the printed stock
  for (let row = 0; row * 34 < A.h + 40; row++) {
    for (let col = 0; col * 40 < A.w + 40; col++) {
      const x = A.x + col * 40 + (row % 2) * 20 + (r() - 0.5) * 18;
      const y = A.y + row * 34 + (r() - 0.5) * 16;
      const rad = 15 + r() * 17;
      const lit = r() < 0.55;
      const color = lit ? mix(tone, glow('#fff2a0'), 0.7) : mix(tone, grey ? '#20242c' : '#7a1800', 0.3);
      const near = 0.45 + 0.55 * Math.max(0, Math.min(1, (y - A.y - A.h * 0.45) / (A.h * 0.4)));
      spot(x, y, rad * 0.25, rad, color, (lit ? 0.34 : 0.16) * near);
    }
  }
  // two warm bands of light across the body
  for (const [fy, a] of [[0.585, 0.42], [0.8, 0.22]] as const) {
    g.save();
    g.translate(A.x + A.w / 2, A.y + A.h * fy);
    g.scale(1, 0.16);
    spot(0, 0, 40, 640, mix(tone, glow('#ffe970'), 0.75), a);
    g.restore();
  }
  // lines in relief, on the foil card: each a lit stroke beside a shaded one
  g.lineWidth = 4;
  for (let k = 0; raised && k < 46; k++) {
    for (const [d, style] of [[0, 'rgba(255,255,255,0.42)'], [4, alpha(mix(tone, '#000000', 0.55), 0.26)]] as const) {
      g.beginPath();
      for (let x = A.x - 10; x <= A.x + A.w + 10; x += 24) {
        const y = A.y - 120 + k * 42 + Math.sin(x / 150 + k * 0.55) * 34 + Math.sin(x / 61 - k * 0.8) * 12 + d;
        if (x === A.x - 10) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokeStyle = style;
      g.stroke();
    }
  }
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.3)' : alpha(mix(tone, '#000000', 0.5), 0.22);
    g.fillRect(A.x + r() * A.w, A.y + r() * A.h, 2.4, 2.4);
  }
}

/** Light and shade just inside an edge, so a window reads as cut into the card. */
export function recess(g: Ctx, A: Box, size: number, strength: number): void {
  const side = (x0: number, y0: number, x1: number, y1: number, box: Box, a: number): void => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(10,6,4,${a})`);
    gr.addColorStop(1, 'rgba(10,6,4,0)');
    g.fillStyle = gr;
    g.fillRect(box.x, box.y, box.w, box.h);
  };
  side(0, A.y, 0, A.y + size, { ...A, h: size }, strength);
  side(A.x, 0, A.x + size, 0, { ...A, w: size }, strength * 0.8);
  side(A.x + A.w, 0, A.x + A.w - size * 0.6, 0, { ...A, x: A.x + A.w - size * 0.6, w: size * 0.6 }, strength * 0.45);
}

/** The thin metal frame the art window stands in: silver, or gold on the foil card. */
export function artFrame(g: Ctx, A: Box, foil: boolean, border: string): void {
  const f = { x: A.x - 14, y: A.y - 14, w: A.w + 28, h: A.h + 28 };
  const base = foil ? '#e8c86a' : isLight(border) ? border : SILVER;
  const metal = g.createLinearGradient(f.x, f.y, f.x + f.w, f.y + f.h);
  [mix(base, '#ffffff', 0.85), base, mix(base, '#000000', 0.25), mix(base, '#ffffff', 0.65), mix(base, '#000000', 0.3)].forEach((c, i) => metal.addColorStop(i / 4, c));
  g.save();
  cast(g, 34, 18, 0.5);
  fill(g, f.x, f.y, f.w, f.h, metal, 8);
  g.restore();
  bevel(g, f.x + 2, f.y + 2, f.w - 4, f.h - 4, 7, 5);
  bevel(g, A.x - 3, A.y - 3, A.w + 6, A.h + 6, 2, 5, false);
}

let rays: HTMLCanvasElement | null = null;
let raysTint: [HTMLCanvasElement, Ctx] | null = null;
/** The holographic lines over the foil card's art: a fan of rays, colored where the light is. */
export function holo(g: Ctx, box: Box, lx: number, strength: number): void {
  const { w, h } = box;
  if (!rays || rays.width !== w || rays.height !== h) {
    const [canvas, q] = layer(w, h);
    q.lineWidth = 2.2;
    q.strokeStyle = '#fff';
    const cx = w * 0.5;
    const cy = h * 1.25;
    for (let i = 0; i < 150; i++) {
      const a = Math.PI + (i / 150) * Math.PI;
      q.beginPath();
      q.moveTo(cx, cy);
      q.quadraticCurveTo(cx + Math.cos(a + 0.12) * h, cy + Math.sin(a + 0.12) * h, cx + Math.cos(a) * h * 2, cy + Math.sin(a) * h * 2);
      q.stroke();
    }
    rays = canvas;
    raysTint = layer(w, h);
  }
  const [tinted, q] = raysTint!;
  q.globalCompositeOperation = 'source-over';
  q.clearRect(0, 0, w, h);
  q.drawImage(rays, 0, 0);
  q.globalCompositeOperation = 'source-in';
  const at = w * (0.5 + lx * 0.55);
  const band = q.createLinearGradient(at - w * 0.45, 0, at + w * 0.45, h * 0.5);
  ['rgba(126,232,218,0)', 'rgba(126,232,218,0.9)', 'rgba(169,162,255,1)', 'rgba(255,156,201,1)', 'rgba(255,216,132,0.9)', 'rgba(255,216,132,0)'].forEach((s, i) => band.addColorStop(i / 5, s));
  q.fillStyle = band;
  q.fillRect(0, 0, w, h);
  g.save();
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = strength;
  g.drawImage(tinted, box.x, box.y);
  g.restore();
}
