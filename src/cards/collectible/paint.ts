/** The printed look of the collectible cards: bevels, card stock, metal and the light over them. */
import { rng } from '../kit';
import { alpha, isDark, mix } from './colors';

type Ctx = CanvasRenderingContext2D;

export const INK = '#1b1712';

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

/** A metal of this color: bands of light and shade across the whole card. */
export function metal(g: Ctx, color: string, w: number, h: number, lx: number): CanvasGradient {
  const k = isDark(color) ? 0.45 : 1;
  const dark = mix(color, '#000000', 0.42);
  const deep = mix(color, '#000000', 0.55);
  const light = mix(color, '#ffffff', 0.5 * k);
  const bright = mix(color, '#ffffff', 0.8 * k);
  const shift = lx * 420;
  const gr = g.createLinearGradient(-200 + shift, -100, w + 200 + shift, h + 100);
  const seq = [dark, light, color, bright, color, dark, light, deep, color, bright, dark];
  seq.forEach((c, i) => gr.addColorStop(i / (seq.length - 1), c));
  return gr;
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

/** Fine grain and veins, as printed card stock has. The same for the same seed. */
export function stock(g: Ctx, x: number, y: number, w: number, h: number, seed: number, color: string, strength = 0.1, veins = 60): void {
  const r = rng(seed);
  const dark = alpha(mix(color, '#000000', 0.6), strength);
  const light = alpha('#ffffff', isDark(color) ? strength * 0.6 : strength * 1.4);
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
  for (let i = 0; i < 2000; i++) {
    g.fillStyle = r() < 0.5 ? dark : light;
    g.fillRect(x + r() * w, y + r() * h, 2.5, 2.5);
  }
  g.restore();
}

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
