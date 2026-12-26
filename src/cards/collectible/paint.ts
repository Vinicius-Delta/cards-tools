/** The printed look of the collectible cards: flat borders, frames, card stock and the light over them. */
import { rng } from '../kit';
import { mix, rgb } from './colors';

type Ctx = CanvasRenderingContext2D;

export const INK = '#1b1712';

/** Whether ink on this color should be dark. */
export const isLight = (hex: string): boolean => {
  const [r, g, b] = rgb(hex);
  return 0.3 * r + 0.59 * g + 0.11 * b > 135;
};

export function rounded(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export function fill(g: Ctx, x: number, y: number, w: number, h: number, style: string | CanvasGradient, r = 0): void {
  rounded(g, x, y, w, h, r);
  g.fillStyle = style;
  g.fill();
}

export function down(g: Ctx, y0: number, y1: number, stops: string[]): CanvasGradient {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c));
  return gr;
}

export function shape(g: Ctx, points: [number, number][]): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

/** A bevelled edge: light from the top left, shade to the bottom right, the same on every card. */
export function bevel(g: Ctx, x: number, y: number, w: number, h: number, r: number, width: number, raised = true): void {
  const gr = g.createLinearGradient(x, y, x + w * 0.75, y + h);
  const hi = 'rgba(255,255,255,0.85)';
  const lo = 'rgba(0,0,0,0.6)';
  gr.addColorStop(0, raised ? hi : lo);
  gr.addColorStop(0.35, raised ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.25)');
  gr.addColorStop(0.65, raised ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.12)');
  gr.addColorStop(1, raised ? lo : hi);
  rounded(g, x, y, w, h, r);
  g.strokeStyle = gr;
  g.lineWidth = width;
  g.stroke();
}

/** A frame round a window: a flat stroke, lit at its outer edge and shaded at its inner one. */
export function inlay(g: Ctx, box: { x: number; y: number; w: number; h: number }, width: number, color: string): void {
  const { x, y, w, h } = box;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.strokeRect(x - width / 2, y - width / 2, w + width, h + width);
  bevel(g, x - width, y - width, w + width * 2, h + width * 2, 2, 3);
  bevel(g, x, y, w, h, 1, 3, false);
}

const GRAIN = 24000;
let grain: HTMLCanvasElement | null = null;
/** The grain of the border stock, drawn once. */
function grainOf(w: number, h: number): HTMLCanvasElement {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = w;
  grain.height = h;
  const g = grain.getContext('2d', { willReadFrequently: true })!;
  const r = rng(91);
  for (let i = 0; i < GRAIN; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.07)';
    g.fillRect(r() * w, r() * h, 2, 2);
  }
  return grain;
}

/** A printed card border: one flat color, one soft light from the top left, a fine grain. */
export function edge(g: Ctx, w: number, h: number, color: string): void {
  fill(g, 0, 0, w, h, color);
  const dark = !isLight(color);
  const gr = g.createLinearGradient(0, 0, w * 0.6, h);
  gr.addColorStop(0, `rgba(255,255,255,${dark ? 0.07 : 0.24})`);
  gr.addColorStop(0.55, 'rgba(255,255,255,0)');
  gr.addColorStop(1, `rgba(0,0,0,${dark ? 0.12 : 0.13})`);
  fill(g, 0, 0, w, h, gr);
  g.drawImage(grainOf(w, h), 0, 0, w, h);
}

/** The keylines that finish it: at the cut edge (radius `outer`) and where it meets the body. */
export function keylines(g: Ctx, w: number, h: number, thick: number, inner: number, color: string, outer: number): void {
  const line = (inset: number, r: number, style: string, width: number): void => {
    rounded(g, inset, inset, w - inset * 2, h - inset * 2, r);
    g.strokeStyle = style;
    g.lineWidth = width;
    g.stroke();
  };
  const dark = !isLight(color);
  line(1.5, outer - 1.5, 'rgba(0,0,0,0.55)', 3);
  line(5, outer - 5, `rgba(255,255,255,${dark ? 0.16 : 0.6})`, 2.5);
  line(thick - 3, inner + 3, `rgba(255,255,255,${dark ? 0.2 : 0.55})`, 2.5);
  line(thick, inner, 'rgba(0,0,0,0.6)', 3);
}

/** Fine grain and veins, as printed card stock has. The same for the same seed. */
export function stock(g: Ctx, x: number, y: number, w: number, h: number, seed: number, dark: string, light: string, veins = 60): void {
  const r = rng(seed);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  for (let i = 0; i < veins; i++) {
    let px = x + r() * w;
    let py = y + r() * h;
    g.strokeStyle = r() < 0.5 ? dark : light;
    g.lineWidth = 1 + r() * 5;
    g.beginPath();
    g.moveTo(px, py);
    for (let k = 0; k < 6; k++) {
      const nx = px + (r() - 0.45) * 130;
      const ny = py + (r() - 0.5) * 90;
      g.quadraticCurveTo(px + (r() - 0.5) * 90, py + (r() - 0.5) * 90, nx, ny);
      px = nx;
      py = ny;
    }
    g.stroke();
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = r() < 0.5 ? dark : light;
    g.fillRect(x + r() * w, y + r() * h, 2.5, 2.5);
  }
  g.restore();
}

/** A tint of `color` pushed toward white by `k`. */
export const pale = (color: string, k: number): string => mix(color, '#ffffff', k);

/** A band of light across the card; `lx` from -1 to 1 is where it is. */
export function glare(g: Ctx, w: number, h: number, lx: number, strength: number): void {
  const at = w * (0.5 + lx * 0.9);
  const gr = g.createLinearGradient(at - 360, 0, at + 360, 420);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.5, `rgba(255,255,255,${strength})`);
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.save();
  g.globalCompositeOperation = 'screen';
  fill(g, 0, 0, w, h, gr, 64);
  g.restore();
}

export function write(g: Ctx, value: string, x: number, y: number, font: string, color: string = INK, align: CanvasTextAlign = 'left'): number {
  g.save();
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(value, x, y);
  const w = g.measureText(value).width;
  g.restore();
  return w;
}
