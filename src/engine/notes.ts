/**
 * A card's notes: a few words outside it, each with a rounded arrow from a point of the card. The
 * arrow draws itself once the card has landed, then the words rise into place.
 */

/** What a card asks to have said about a point of its face, in face pixels. */
export interface Note {
  text: string;
  x: number;
  y: number;
  /** How far the point's mark reaches from its middle. */
  r: number;
  /** The side of the card the point is on. */
  side: -1 | 1;
  /** Seconds into the card's content at which it starts to draw. */
  at: number;
}

/** A note placed in a picture, in its pixels. */
export interface PlacedNote {
  text: string;
  x: number;
  y: number;
  r: number;
  side: -1 | 1;
  /** Where the point is with the card at rest: which way the notes go is settled by this. */
  home: { x: number; y: number; r: number };
  /** Seconds since it started to draw. */
  t: number;
  alpha: number;
}

export const NOTE_LIMIT = 16;
/** Seconds after which a note is all there and no longer changes. */
export const NOTE_DRAWN = 0.9;

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
type P = [number, number];

/** A CSS `cubic-bezier` timing curve: how far along at the fraction `x` of its time. */
function curve(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const axis = (a: number, b: number, u: number): number => 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u ** 2 * b + u ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (axis(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return axis(y1, y2, (lo + hi) / 2);
  };
}

/** The line: it gathers speed gently and takes long to come to rest. */
const DRAW = curve(0.5, 0, 0.15, 1);
/** The words' rise: quick to leave, a long soft landing. */
const RISE = curve(0.16, 1, 0.3, 1);
/** Fades: no edge at either end. */
const FADE = curve(0.33, 0, 0.2, 1);

/** A part of the picture the notes stay out of: the header's words and the page's captions. */
export interface Taken {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where the words and the arrow go. `over` the card, or at its sides as a wide video has room for:
 * there the words sit `up` from the point, or `down` from it where up is taken.
 */
type Way = 'over' | 'up' | 'down';

function route(W: number, n: PlacedNote, way: Way, u: number, half: number, px: number) {
  const { side, x: bx, y: by, r } = n;
  const within = (x: number): number => Math.min(W - 24 * u - half, Math.max(24 * u + half, x));
  if (way === 'over') {
    // the words above the point, a little to the outside
    const x = within(bx + side * r * 0.7);
    const base = by - r - 112 * u;
    const from: P = [bx + side * r * 0.72, by - r * 0.84];
    const to: P = [x, base + 26 * u];
    // one bulge to the outside, so that it reads as a single round stroke
    const c1: P = [from[0] + side * 58 * u, from[1] - 28 * u];
    const c2: P = [to[0] + side * 52 * u, to[1] + 40 * u];
    return { x, base, from, c1, c2, to };
  }
  // lower down the figure may stand out of the card, so the words keep further off
  const edge = bx + side * (r + (way === 'up' ? 66 : 90) * u);
  const x = within(side < 0 ? Math.min(edge - half, bx - 265 * u) : Math.max(edge + half, bx + 275 * u));
  if (way === 'down') {
    const base = by + 150 * u;
    const from: P = [bx + side * (r + 14 * u), by + 6 * u];
    const to: P = [x, base - px - 8 * u];
    const c1: P = [from[0] + side * 72 * u, from[1] - 12 * u];
    const c2: P = [to[0], to[1] - 74 * u];
    return { x, base, from, c1, c2, to };
  }
  const base = by - 92 * u;
  const from: P = [bx + side * (r + 14 * u), by - 6 * u];
  const to: P = [x, base + 28 * u];
  const c1: P = [from[0] + side * 72 * u, from[1] + 12 * u];
  const c2: P = [to[0], to[1] + 74 * u];
  return { x, base, from, c1, c2, to };
}

const along = (a: P, b: P, c: P, d: P, t: number): P => {
  const m = 1 - t;
  const f = (i: 0 | 1): number => m * m * m * a[i] + 3 * m * m * t * b[i] + 3 * m * t * t * c[i] + t * t * t * d[i];
  return [f(0), f(1)];
};

export interface NoteStyle {
  ink: string;
  /** The font for words `px` tall. */
  font(px: number): string;
  /** A rim round the words and the arrow, for a picture that may be laid over anything. */
  rim?: string;
}

/** Whether a route's words or arrow reach into a taken part, or nearer to it than `gap`. */
function runsInto(way: ReturnType<typeof route>, half: number, px: number, gap: number, taken: Taken[]): boolean {
  return taken.some((b) => {
    const inside = (x: number, y: number): boolean => x > b.x - gap && x < b.x + b.w + gap && y > b.y - gap && y < b.y + b.h + gap;
    const words = way.x + half > b.x - gap && way.x - half < b.x + b.w + gap && way.base + px * 0.25 > b.y - gap && way.base - px < b.y + b.h + gap;
    return words || Array.from({ length: 25 }, (_, i) => along(way.from, way.c1, way.c2, way.to, i / 24)).some(([x, y]) => inside(x, y));
  });
}

/**
 * Draws the notes on a picture of `width` by `height`. A wide video has them beside the card: over
 * the points, or under them when the header or a caption is in the way of either.
 */
export function drawNotes(g: CanvasRenderingContext2D, notes: PlacedNote[], width: number, height: number, style: NoteStyle, alone = false, taken: Taken[] = []): void {
  const beside = !alone && width > height;
  // all are measured before any is drawn: the two go the same way, from the first frame on
  const set = notes.map((n) => {
    // beside the card the sizes go with the picture, over it with the card
    const u = beside ? height / 1080 : n.r / 99;
    let px = (beside ? 40 : 46) * u;
    const room = Math.min((beside ? 350 : 440) * u, (width - 72 * u) / 2);
    g.font = style.font(px);
    while (g.measureText(n.text).width > room && px > 24 * u) g.font = style.font((px -= u));
    return { n, u, px, half: g.measureText(n.text).width / 2 };
  });
  const lower = beside && set.some(({ n, u, px, half }) => runsInto(route(width, { ...n, ...n.home }, 'up', u, half, px), half, px, 18 * u, taken));
  for (const { n, u: unit, px, half } of set) {
    if (n.t <= 0 || n.alpha <= 0.001) continue;
    const alpha = FADE(n.alpha);
    g.save();
    g.globalAlpha = alpha;
    g.font = style.font(px);
    const way = route(width, n, !beside ? 'over' : lower ? 'down' : 'up', unit, half, px);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const stroke = (path: () => void): void => {
      for (const [color, wide] of style.rim ? ([[style.rim, 13], [style.ink, 5.5]] as const) : ([[style.ink, 5.5]] as const)) {
        g.strokeStyle = color;
        g.lineWidth = wide * unit;
        g.beginPath();
        path();
        g.stroke();
      }
    };
    // the line, by its length, so that the curve above is the pace that is seen
    const steps = 64;
    const points = Array.from({ length: steps + 1 }, (_, i) => along(way.from, way.c1, way.c2, way.to, i / steps));
    const lengths = [0];
    for (let i = 1; i <= steps; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const drawn = DRAW(n.t / 0.6);
    const reach = drawn * lengths[steps];
    let k = 1;
    while (k < steps && lengths[k] < reach) k++;
    const part = (reach - lengths[k - 1]) / (lengths[k] - lengths[k - 1] || 1);
    const tip: P = [points[k - 1][0] + (points[k][0] - points[k - 1][0]) * part, points[k - 1][1] + (points[k][1] - points[k - 1][1]) * part];
    g.globalAlpha = alpha * FADE(n.t / 0.16);
    stroke(() => {
      g.moveTo(way.from[0], way.from[1]);
      for (let i = 1; i < k; i++) g.lineTo(...points[i]);
      g.lineTo(...tip);
    });
    // the head rides the tip, growing out of it and turning with the line
    const size = FADE((drawn - 0.08) / 0.62);
    if (size > 0) {
      const u = (k - 1 + part) / steps;
      const slope = (i: 0 | 1): number => (1 - u) ** 2 * (way.c1[i] - way.from[i]) + 2 * (1 - u) * u * (way.c2[i] - way.c1[i]) + u * u * (way.to[i] - way.c2[i]);
      const heading = Math.atan2(slope(1), slope(0));
      const len = 20 * unit * size;
      stroke(() => {
        g.moveTo(tip[0] - len * Math.cos(heading - 0.66), tip[1] - len * Math.sin(heading - 0.66));
        g.lineTo(...tip);
        g.lineTo(tip[0] - len * Math.cos(heading + 0.66), tip[1] - len * Math.sin(heading + 0.66));
      });
    }
    // the words set off while the line is still coming to rest
    const since = n.t - 0.28;
    if (since > 0) {
      g.globalAlpha = alpha * FADE(since / 0.5);
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      const y = way.base + 16 * unit * (1 - RISE(since / 0.6));
      if (style.rim) {
        g.strokeStyle = style.rim;
        g.lineWidth = 9 * unit;
        g.strokeText(n.text, way.x, y);
      }
      g.fillStyle = style.ink;
      g.fillText(n.text, way.x, y);
    }
    g.restore();
  }
}
