/**
 * The card backs: one original pattern per theme, the same on every card of a deck, drawn in the
 * theme's five colors. Changing a color recolors the pattern; only picking another theme changes it.
 */
import type { Format } from './types';

export const BACK_PATTERNS = ['arches', 'orbits', 'waves', 'citrus', 'riso', 'blueprint', 'steps', 'swiss', 'sunburst', 'mosaic'] as const;

export type BackPattern = (typeof BACK_PATTERNS)[number];

export interface CardBack {
  pattern: BackPattern;
  /** The theme's five base colors. */
  colors: string[];
}

/** Size the patterns are drawn at (3:4, 3:2 for wide cards, 4:5 for posts); callers scale the context to their own size. */
export const backSize = (format: Format = '9:16'): { w: number; h: number } => (format === '16:9' ? { w: 900, h: 600 } : { w: 600, h: format === '4:5' ? 750 : 800 });

// the size of the back being drawn (drawing is synchronous, so one at a time)
let W = 600;
let H = 800;
const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;

function circle(g: Ctx, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
}

function arches(g: Ctx, [paper, sage, amber, ink, lilac]: string[]): void {
  g.fillStyle = ink;
  g.fillRect(0, 0, W, H);
  const s = 108;
  const cols = Math.floor(W / s);
  const rows = Math.floor(H / s);
  const x0 = (W - cols * s) / 2;
  const y0 = (H - rows * s) / 2;
  const tones = [sage, amber, lilac, paper];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.save();
      g.translate(x0 + c * s + s / 2, y0 + r * s + s / 2);
      if ((r + c) % 2) g.rotate(Math.PI);
      g.translate(0, s / 2);
      [46, 32, 18].forEach((rad, i) => {
        g.strokeStyle = tones[(r + i) % 4];
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(-rad, -8);
        g.lineTo(-rad, -44);
        g.arc(0, -44, rad, Math.PI, 0);
        g.lineTo(rad, -8);
        g.stroke();
      });
      g.restore();
    }
  }
}

function star(g: Ctx, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
}

function orbits(g: Ctx, [night, slate, violet, teal, cream]: string[]): void {
  g.fillStyle = night;
  g.fillRect(0, 0, W, H);
  const cx = W / 2;
  const cy = H / 2;
  for (let i = 1; i <= 11; i++) {
    const r = i * 48;
    g.strokeStyle = i % 3 === 0 ? violet : slate;
    g.lineWidth = i % 3 === 0 ? 3 : 2;
    circle(g, cx, cy, r);
    g.stroke();
    const n = 1 + (i % 3);
    for (let k = 0; k < n; k++) {
      const a = i * 2.4 + (k * TAU) / n;
      g.fillStyle = [teal, cream, violet][(i + k) % 3];
      circle(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, [9, 5, 13][(i + 2 * k) % 3]);
      g.fill();
    }
  }
  star(g, cx, cy, 46, cream);
  for (const [x, y, r] of [[90, 96, 20], [505, 130, 13], [112, 690, 13], [488, 694, 24], [520, 420, 9], [70, 300, 9]]) star(g, (x * W) / 600, (y * H) / 800, r, cream);
}

function waves(g: Ctx, [foam, deep, blue, mint, coral]: string[]): void {
  g.fillStyle = deep;
  g.fillRect(0, 0, W, H);
  const tones = [blue, mint, blue, foam];
  g.lineCap = 'round';
  // one coral wave just below the middle
  const accent = Math.floor((H / 2 + 30) / 44);
  for (let i = 0, y = 34; y < H + 20; i++, y += 44) {
    g.strokeStyle = i === accent ? coral : tones[i % 4];
    g.lineWidth = i === accent ? 16 : [14, 6, 9, 4][i % 4];
    g.beginPath();
    for (let x = -20; x <= W + 20; x += 6) {
      const yy = y + Math.sin((x / 150) * TAU + (i % 2) * Math.PI) * 15;
      if (x === -20) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.stroke();
  }
}

function citrus(g: Ctx, [cream, yellow, orange, green, leaf]: string[]): void {
  g.fillStyle = green;
  g.fillRect(0, 0, W, H);
  const slice = (x: number, y: number, r: number, rind: string, rot: number): void => {
    g.fillStyle = rind;
    circle(g, x, y, r);
    g.fill();
    g.fillStyle = cream;
    circle(g, x, y, r * 0.86);
    g.fill();
    g.fillStyle = rind;
    for (let k = 0; k < 8; k++) {
      const a = rot + (k * TAU) / 8;
      g.beginPath();
      g.moveTo(x + Math.cos(a + TAU / 16) * r * 0.14, y + Math.sin(a + TAU / 16) * r * 0.14);
      g.arc(x, y, r * 0.74, a + 0.07, a + TAU / 8 - 0.07);
      g.closePath();
      g.fill();
    }
  };
  for (let r = -1; r <= Math.ceil(H / 172); r++) {
    for (let c = -1; c <= Math.ceil(W / 200); c++) {
      const x = c * 200 + (r % 2 ? 200 : 100);
      const y = r * 172 + 56;
      slice(x, y, 80, (r + c + 8) % 2 ? yellow : orange, (r + c) * 0.3);
      g.fillStyle = leaf;
      g.save();
      g.translate(x + 100, y);
      g.rotate((r + c) % 2 ? 0.8 : -0.8);
      g.beginPath();
      g.ellipse(0, 0, 11, 24, 0, 0, TAU);
      g.fill();
      g.restore();
    }
  }
}

function riso(g: Ctx, [paper, pink, blue, ink, yellow]: string[]): void {
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  const dot = (x: number, y: number, r: number, color: string): void => {
    g.fillStyle = color;
    circle(g, (x * W) / 600, (y * H) / 800, r);
    g.fill();
  };
  // overlapping inks, multiplied as in a two-pass print
  g.save();
  g.globalCompositeOperation = 'multiply';
  dot(230, 270, 190, pink);
  dot(380, 330, 190, blue);
  dot(300, 540, 190, yellow);
  dot(410, 640, 110, pink);
  dot(150, 620, 70, blue);
  g.restore();
  g.fillStyle = ink;
  for (const [x0, y0] of [[60, 60], [W - 190, H - 180]]) {
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 6; col++) {
        circle(g, x0 + col * 22 + (row % 2) * 11, y0 + row * 22, 3);
        g.fill();
      }
    }
  }
}

function blueprint(g: Ctx, [night, mid, cyan, , chalk]: string[]): void {
  g.fillStyle = night;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = mid;
  const rule = (x0: number, y0: number, x1: number, y1: number, width: number): void => {
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  for (let x = 0; x <= W; x += 25) rule(x, 0, x, H, x % 100 ? 1 : 2.5);
  for (let y = 0; y <= H; y += 25) rule(0, y, W, y, y % 100 ? 1 : 2.5);
  const cx = W / 2;
  const cy = H / 2;
  g.strokeStyle = cyan;
  for (const r of [70, 150, 225]) {
    g.lineWidth = 3;
    circle(g, cx, cy, r);
    g.stroke();
  }
  g.setLineDash([14, 10]);
  rule(cx - 270, cy, cx + 270, cy, 3);
  rule(cx, cy - 270, cx, cy + 270, 3);
  g.setLineDash([]);
  g.strokeStyle = chalk;
  for (let k = 0; k < 48; k++) {
    const a = (k * TAU) / 48;
    const r = k % 4 ? 214 : 202;
    rule(cx + Math.cos(a) * r, cy + Math.sin(a) * r, cx + Math.cos(a) * 225, cy + Math.sin(a) * 225, 3);
  }
  g.lineWidth = 3;
  g.strokeRect(cx - 106, cy - 106, 212, 212);
}

function steps(g: Ctx, [sand, clay, ochre, brown, olive]: string[]): void {
  g.fillStyle = sand;
  g.fillRect(0, 0, W, H);
  const tones = [clay, ochre, brown, olive];
  const u = 25;
  for (let band = 0, y = -10; y < H; band++, y += 100) {
    for (let i = -1; i <= Math.ceil(W / 150); i++) {
      const x = i * 150 + (band % 2 ? 75 : 0);
      g.fillStyle = tones[(band + i + 8) % 4];
      for (let s = 0; s < 3; s++) g.fillRect(x + s * u, y + 75 - (s + 1) * u, 150 - 2 * s * u - 6, u - 4);
    }
  }
}

function swiss(g: Ctx, [paper, red, grey, black, white]: string[]): void {
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  const r = (x: number, y: number, w: number, h: number, color: string): void => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  // the grid is laid out for the tall card; on a wide one it is pressed into the height
  const ky = H / 800;
  const half = W / 2;
  r(56, 56 * ky, half - 64, 150 * ky, black);
  [grey, grey, black].forEach((c, i) => r(half + 8, (56 + i * 60) * ky, half - 64, 30 * ky, c));
  g.fillStyle = red;
  circle(g, half, H * 0.525, 190 * Math.min(1, ky * 1.1));
  g.fill();
  r(56, H * 0.525 - 10, W - 112, 20, white);
  r(56, 630 * ky, 110, 114 * ky, black);
  r(182, 630 * ky, 110, 114 * ky, grey);
  r(half + 8, 630 * ky, half - 64, 24, black);
  r(half + 8, 720 * ky, half - 64, 24, red);
}

/** An engraved sunburst with a halftone edge. */
function sunburst(g: Ctx, [paper, black, , blue]: string[]): void {
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  const cx = W / 2;
  const cy = H / 2;
  g.save();
  g.globalAlpha = 0.16;
  g.fillStyle = black;
  for (let k = 0; k < 72; k += 2) {
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, 700, (k * TAU) / 72, ((k + 1) * TAU) / 72);
    g.closePath();
    g.fill();
  }
  g.restore();
  g.fillStyle = black;
  for (let y = 0; y < H; y += 18) {
    for (let x = 0; x < W; x += 18) {
      const r = (Math.hypot(x - cx, y - cy) - 210) / 70;
      if (r > 0) {
        circle(g, x, y, Math.min(5.5, r));
        g.fill();
      }
    }
  }
  g.fillStyle = paper;
  circle(g, cx, cy, 170);
  g.fill();
  g.strokeStyle = black;
  g.lineWidth = 6;
  circle(g, cx, cy, 170);
  g.stroke();
  g.lineWidth = 2;
  circle(g, cx, cy, 152);
  g.stroke();
  g.fillStyle = blue;
  g.beginPath();
  for (let k = 0; k < 16; k++) {
    const a = (k * TAU) / 16 - TAU / 4;
    const r = k % 2 ? 44 : 120;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
}

/** Quarter circles in a grid of tiles. */
function mosaic(g: Ctx, [mist, lilac, peach, plum, mint]: string[]): void {
  const s = 120;
  const tones = [lilac, peach, mint, plum, mist];
  g.fillStyle = mist;
  g.fillRect(0, 0, W, H);
  for (let r = 0; r <= Math.ceil(H / s); r++) {
    for (let c = 0; c < Math.ceil(W / s); c++) {
      const x = c * s;
      const y = r * s - 40;
      g.fillStyle = tones[(c * 2 + r) % 5];
      g.fillRect(x, y, s, s);
      const turn = (c * 3 + r * 5) % 4;
      const cx = x + (turn === 1 || turn === 2 ? s : 0);
      const cy = y + (turn >= 2 ? s : 0);
      g.fillStyle = tones[(c * 2 + r + 2) % 5];
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, s, (turn * TAU) / 4, ((turn + 1) * TAU) / 4);
      g.closePath();
      g.fill();
    }
  }
}

/** Which theme color paints each pattern's frame, and which the thin line inside it. */
const PATTERNS: Record<BackPattern, { draw: (g: Ctx, colors: string[]) => void; frame: number; line: number }> = {
  arches: { draw: arches, frame: 3, line: 2 },
  orbits: { draw: orbits, frame: 0, line: 2 },
  waves: { draw: waves, frame: 1, line: 3 },
  citrus: { draw: citrus, frame: 3, line: 1 },
  riso: { draw: riso, frame: 0, line: 3 },
  blueprint: { draw: blueprint, frame: 3, line: 2 },
  steps: { draw: steps, frame: 3, line: 2 },
  swiss: { draw: swiss, frame: 0, line: 3 },
  sunburst: { draw: sunburst, frame: 1, line: 0 },
  mosaic: { draw: mosaic, frame: 3, line: 0 },
};

/** Draws one back over a `backSize(format)` area, square-cornered (the card's shape rounds it). */
export function drawBackArt(g: Ctx, back: CardBack, format?: Format, size: { w: number; h: number } = backSize(format)): void {
  ({ w: W, h: H } = size);
  const { draw, frame, line } = PATTERNS[back.pattern];
  g.save();
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  draw(g, back.colors);
  g.strokeStyle = back.colors[frame];
  g.lineWidth = 56;
  g.beginPath();
  g.roundRect(0, 0, W, H, 38);
  g.stroke();
  // outside the rounded frame: the corners, for where the shape is not rounded by the caller
  g.fillStyle = back.colors[frame];
  g.beginPath();
  g.rect(0, 0, W, H);
  g.roundRect(0, 0, W, H, 38);
  g.fill('evenodd');
  g.strokeStyle = back.colors[line];
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(30, 30, W - 60, H - 60, 20);
  g.stroke();
  g.restore();
}
