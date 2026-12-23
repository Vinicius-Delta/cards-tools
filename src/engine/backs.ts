/**
 * The card backs: one original pattern per theme, the same on every card of a deck, drawn in the
 * theme's five colors. Changing a color recolors the pattern; only picking another theme changes it.
 */
export type BackPattern = 'arches' | 'orbits' | 'waves' | 'citrus';

export const BACK_PATTERNS: readonly BackPattern[] = ['arches', 'orbits', 'waves', 'citrus'];

export interface CardBack {
  pattern: BackPattern;
  /** The theme's five base colors. */
  colors: string[];
}

/** Size the patterns are drawn at (3:4); callers scale the context to their own size. */
export const BACK_W = 600;
export const BACK_H = 800;

const W = BACK_W;
const H = BACK_H;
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
  const cols = 5;
  const rows = 7;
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
  for (const [x, y, r] of [[90, 96, 20], [505, 130, 13], [112, 690, 13], [488, 694, 24], [520, 420, 9], [70, 300, 9]]) star(g, x, y, r, cream);
}

function waves(g: Ctx, [foam, deep, blue, mint, coral]: string[]): void {
  g.fillStyle = deep;
  g.fillRect(0, 0, W, H);
  const tones = [blue, mint, blue, foam];
  g.lineCap = 'round';
  for (let i = 0, y = 34; y < H + 20; i++, y += 44) {
    g.strokeStyle = i === 9 ? coral : tones[i % 4];
    g.lineWidth = i === 9 ? 16 : [14, 6, 9, 4][i % 4];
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
  for (let r = -1; r <= 5; r++) {
    for (let c = -1; c <= 3; c++) {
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

/** Which theme color paints each pattern's frame, and which the thin line inside it. */
const PATTERNS: Record<BackPattern, { draw: (g: Ctx, colors: string[]) => void; frame: number; line: number }> = {
  arches: { draw: arches, frame: 3, line: 2 },
  orbits: { draw: orbits, frame: 0, line: 2 },
  waves: { draw: waves, frame: 1, line: 3 },
  citrus: { draw: citrus, frame: 3, line: 1 },
};

/** Draws one back over a BACK_W x BACK_H area, square-cornered (the card's shape rounds it). */
export function drawBackArt(g: Ctx, back: CardBack): void {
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
