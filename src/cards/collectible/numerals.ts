/**
 * The impact card's numerals, drawn here: heavy, condensed, square-shouldered and slanted, each in a
 * box one unit tall. White, one fine dark line around it and a short soft shadow.
 */
type Ctx = CanvasRenderingContext2D;
type Point = [number, number];
interface Digit {
  w: number;
  outer: Point[];
  holes?: Point[][];
}
const box = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

const DIGITS: Digit[] = [
  { w: 0.62, outer: box(0, 0, 0.62, 1), holes: [box(0.23, 0.22, 0.16, 0.56)] },
  { w: 0.46, outer: [[0.16, 0], [0.46, 0], [0.46, 1], [0.21, 1], [0.21, 0.29], [0, 0.29], [0, 0.11]] },
  { w: 0.62, outer: [[0, 0], [0.62, 0], [0.62, 0.6], [0.25, 0.6], [0.25, 0.79], [0.62, 0.79], [0.62, 1], [0, 1], [0, 0.4], [0.37, 0.4], [0.37, 0.21], [0.23, 0.21], [0.23, 0.31], [0, 0.31]] },
  { w: 0.62, outer: [[0, 0], [0.62, 0], [0.62, 1], [0, 1], [0, 0.71], [0.23, 0.71], [0.23, 0.79], [0.38, 0.79], [0.38, 0.6], [0.11, 0.6], [0.11, 0.4], [0.38, 0.4], [0.38, 0.21], [0.23, 0.21], [0.23, 0.29], [0, 0.29]] },
  { w: 0.68, outer: [[0.34, 0], [0.59, 0], [0.59, 0.61], [0.68, 0.61], [0.68, 0.8], [0.59, 0.8], [0.59, 1], [0.36, 1], [0.36, 0.8], [0, 0.8], [0, 0.6]], holes: [[[0.36, 0.27], [0.36, 0.61], [0.19, 0.61]]] },
  { w: 0.62, outer: [[0, 0], [0.61, 0], [0.61, 0.21], [0.24, 0.21], [0.24, 0.39], [0.62, 0.39], [0.62, 1], [0, 1], [0, 0.71], [0.23, 0.71], [0.23, 0.79], [0.39, 0.79], [0.39, 0.6], [0, 0.6]] },
  { w: 0.62, outer: [[0, 0], [0.62, 0], [0.62, 0.29], [0.39, 0.29], [0.39, 0.21], [0.24, 0.21], [0.24, 0.39], [0.62, 0.39], [0.62, 1], [0, 1]], holes: [box(0.23, 0.6, 0.16, 0.19)] },
  { w: 0.62, outer: [[0, 0], [0.62, 0], [0.62, 0.21], [0.36, 1], [0.1, 1], [0.34, 0.21], [0.21, 0.21], [0.21, 0.31], [0, 0.31]] },
  { w: 0.62, outer: [[0.02, 0], [0.6, 0], [0.6, 0.43], [0.55, 0.5], [0.62, 0.57], [0.62, 1], [0, 1], [0, 0.57], [0.07, 0.5], [0.02, 0.43]], holes: [box(0.23, 0.2, 0.16, 0.2), box(0.23, 0.6, 0.16, 0.2)] },
  { w: 0.62, outer: [[0, 0], [0.62, 0], [0.62, 1], [0, 1], [0, 0.71], [0.23, 0.71], [0.23, 0.79], [0.38, 0.79], [0.38, 0.61], [0, 0.61]], holes: [box(0.23, 0.21, 0.16, 0.19)] },
];
const SLANT = 0.2;
const GAP = 0.07;

/** A closed outline with its corners rounded by `r`. */
function rounded(g: Ctx, points: Point[], r: number): void {
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = points.length;
  g.moveTo(...mid(points[n - 1], points[0]));
  for (let i = 0; i < n; i++) g.arcTo(...points[i], ...points[(i + 1) % n], r);
  g.closePath();
}

/** `value` centered on (`cx`, `cy`), `h` tall; two digits are drawn a little smaller. */
export function numeral(g: Ctx, value: number, cx: number, cy: number, h: number, line: string): void {
  const digits = String(value).split('').map((c) => DIGITS[Number(c)]);
  if (digits.length > 1) h *= 0.76;
  const total = digits.reduce((s, d) => s + d.w, 0) + GAP * (digits.length - 1);
  g.save();
  g.lineJoin = 'round';
  g.beginPath();
  let at = cx - (total * h) / 2;
  for (const d of digits) {
    const left = at;
    const place = ([x, y]: Point): Point => [left + x * h + (0.5 - y) * h * SLANT, cy + (y - 0.5) * h];
    rounded(g, d.outer.map(place), h * 0.045);
    for (const hole of d.holes ?? []) rounded(g, hole.map(place), h * 0.015);
    at += (d.w + GAP) * h;
  }
  g.shadowColor = 'rgba(8,4,40,0.55)';
  g.shadowBlur = h * 0.05;
  g.shadowOffsetY = h * 0.035;
  g.shadowOffsetX = -h * 0.015;
  g.strokeStyle = line;
  g.lineWidth = h * 0.105;
  g.stroke();
  g.shadowColor = 'transparent';
  const face = g.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  face.addColorStop(0, '#ffffff');
  face.addColorStop(0.62, '#ffffff');
  face.addColorStop(1, '#eceaf6');
  g.fillStyle = face;
  g.fill('evenodd');
  g.restore();
}
