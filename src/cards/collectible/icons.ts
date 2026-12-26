/**
 * The marks on the collectible cards: a round badge with one bold shape on it. Original drawings,
 * all in this file, so that a new set can replace them without touching the card layouts.
 */
export type IconKind =
  | 'grass'
  | 'fire'
  | 'water'
  | 'lightning'
  | 'psychic'
  | 'fighting'
  | 'darkness'
  | 'metal'
  | 'light'
  | 'earth'
  | 'wind'
  | 'colorless';

type Ctx = CanvasRenderingContext2D;
type Point = [number, number];

const TAU = Math.PI * 2;
const at = (x: number, y: number, r: number, a: number): Point => [x + Math.cos(a) * r, y + Math.sin(a) * r];

function poly(g: Ctx, points: Point[]): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

function disc(g: Ctx, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function leaf(g: Ctx, x: number, y: number, length: number, width: number, a: number): void {
  const tip = at(x, y, length, a);
  const mid = at(x, y, length * 0.5, a);
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(...at(...mid, width, a - Math.PI / 2), ...tip);
  g.quadraticCurveTo(...at(...mid, width, a + Math.PI / 2), x, y);
  g.fill();
}

/** Each shape fills a circle of radius `r`; `ground` is the badge's own color, for holes. */
const GLYPHS: Record<IconKind, (g: Ctx, x: number, y: number, r: number, ground: string) => void> = {
  grass(g, x, y, r) {
    leaf(g, x, y + r * 0.45, r * 1.45, r * 0.85, -Math.PI * 0.77);
    leaf(g, x, y + r * 0.45, r * 1.45, r * 0.85, -Math.PI * 0.23);
    g.fillRect(x - r * 0.11, y + r * 0.2, r * 0.22, r * 0.75);
  },
  fire(g, x, y, r) {
    g.beginPath();
    g.moveTo(x + r * 0.1, y - r * 1.05);
    g.bezierCurveTo(x + r * 0.2, y - r * 0.45, x + r * 0.85, y - r * 0.3, x + r * 0.78, y + r * 0.3);
    g.bezierCurveTo(x + r * 0.72, y + r * 1.15, x - r * 0.72, y + r * 1.15, x - r * 0.78, y + r * 0.3);
    g.bezierCurveTo(x - r * 0.82, y - r * 0.1, x - r * 0.6, y - r * 0.35, x - r * 0.42, y - r * 0.55);
    g.bezierCurveTo(x - r * 0.36, y - r * 0.2, x - r * 0.2, y - r * 0.12, x - r * 0.06, y - r * 0.14);
    g.bezierCurveTo(x - r * 0.22, y - r * 0.55, x - r * 0.1, y - r * 0.85, x + r * 0.1, y - r * 1.05);
    g.fill();
  },
  water(g, x, y, r) {
    g.beginPath();
    g.moveTo(x, y - r * 1.05);
    g.bezierCurveTo(x + r * 0.3, y - r * 0.5, x + r * 0.78, y - r * 0.05, x + r * 0.76, y + r * 0.34);
    g.arc(x, y + r * 0.34, r * 0.76, 0, Math.PI);
    g.bezierCurveTo(x - r * 0.78, y - r * 0.05, x - r * 0.3, y - r * 0.5, x, y - r * 1.05);
    g.fill();
  },
  lightning(g, x, y, r) {
    poly(g, [
      [x + r * 0.28, y - r * 1.08],
      [x - r * 0.66, y + r * 0.16],
      [x - r * 0.08, y + r * 0.16],
      [x - r * 0.3, y + r * 1.08],
      [x + r * 0.68, y - r * 0.22],
      [x + r * 0.08, y - r * 0.22],
    ]);
    g.fill();
  },
  psychic(g, x, y, r, ground) {
    g.beginPath();
    g.moveTo(x - r * 1.05, y);
    g.quadraticCurveTo(x, y - r * 1.15, x + r * 1.05, y);
    g.quadraticCurveTo(x, y + r * 1.15, x - r * 1.05, y);
    g.fill();
    g.fillStyle = ground;
    disc(g, x, y, r * 0.3);
  },
  fighting(g, x, y, r) {
    poly(g, [...Array(16)].map((_, i) => at(x, y, i % 2 ? r * 0.5 : r * 1.08, (i * TAU) / 16 - Math.PI / 2)));
    g.fill();
  },
  darkness(g, x, y, r, ground) {
    disc(g, x, y, r * 0.95);
    g.fillStyle = ground;
    disc(g, x + r * 0.5, y - r * 0.32, r * 0.74);
  },
  metal(g, x, y, r, ground) {
    poly(g, [...Array(6)].map((_, i) => at(x, y, r * 1.04, (i * TAU) / 6)));
    g.fill();
    g.fillStyle = ground;
    disc(g, x, y, r * 0.4);
  },
  light(g, x, y, r) {
    disc(g, x, y, r * 0.45);
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      poly(g, [at(x, y, r * 1.08, a), at(x, y, r * 0.62, a - 0.24), at(x, y, r * 0.62, a + 0.24)]);
      g.fill();
    }
  },
  earth(g, x, y, r) {
    poly(g, [
      [x - r * 1.05, y + r * 0.7],
      [x - r * 0.32, y - r * 0.62],
      [x + r * 0.06, y - r * 0.02],
      [x + r * 0.38, y - r * 0.42],
      [x + r * 1.05, y + r * 0.7],
    ]);
    g.fill();
  },
  wind(g, x, y, r) {
    g.lineWidth = r * 0.24;
    g.lineCap = 'round';
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const k = i / 60;
      const [px, py] = at(x, y, r * (0.1 + 0.85 * k), k * TAU * 1.6 - Math.PI);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.stroke();
  },
  colorless(g, x, y, r) {
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 - Math.PI / 2;
      if (!i) g.moveTo(...at(x, y, r * 1.08, a));
      g.quadraticCurveTo(...at(x, y, r * 0.24, a + Math.PI / 4), ...at(x, y, r * 1.08, a + Math.PI / 2));
    }
    g.fill();
  },
};

/** A badge of radius `r`: a disc of `ground` with the shape in `ink`, edged so that it stands off any card. */
export function badge(g: Ctx, x: number, y: number, r: number, kind: IconKind, ground: string, ink: string): void {
  g.save();
  g.fillStyle = ground;
  disc(g, x, y, r);
  g.strokeStyle = 'rgba(16,14,20,0.75)';
  g.lineWidth = Math.max(2, r * 0.09);
  g.stroke();
  g.beginPath();
  g.arc(x, y, r * 0.87, 0, TAU);
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = Math.max(1, r * 0.05);
  g.stroke();
  g.fillStyle = ink;
  g.strokeStyle = ink;
  GLYPHS[kind](g, x, y, r * 0.58, ground);
  g.restore();
}
