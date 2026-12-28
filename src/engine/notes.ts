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
  /** Seconds since it started to draw. */
  t: number;
  alpha: number;
}

export const NOTE_LIMIT = 16;
/** Seconds after which a note is all there and no longer changes. */
export const NOTE_DRAWN = 0.7;

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const out = (v: number): number => 1 - (1 - clamp(v)) ** 3;
type P = [number, number];

/**
 * Where the words and the arrow go. `beside`: at the sides of the card, as a wide video has room for;
 * otherwise over it.
 */
function route(W: number, n: PlacedNote, beside: boolean, u: number, half: number) {
  const { side, x: bx, y: by, r } = n;
  const within = (x: number): number => Math.min(W - 24 * u - half, Math.max(24 * u + half, x));
  if (!beside) {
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
  const edge = bx + side * (r + 66 * u);
  const x = within(side < 0 ? Math.min(edge - half, bx - 265 * u) : Math.max(edge + half, bx + 275 * u));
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

/** Draws the notes on a picture of `width` by `height`. A wide video has them beside the card. */
export function drawNotes(g: CanvasRenderingContext2D, notes: PlacedNote[], width: number, height: number, style: NoteStyle, alone = false): void {
  const beside = !alone && width > height;
  for (const n of notes) {
    if (n.t <= 0 || n.alpha <= 0.001) continue;
    // beside the card the sizes go with the picture, over it with the card
    const u = beside ? height / 1080 : n.r / 99;
    let px = (beside ? 40 : 46) * u;
    const room = Math.min((beside ? 350 : 440) * u, (width - 72 * u) / 2);
    g.save();
    g.globalAlpha = n.alpha;
    g.font = style.font(px);
    while (g.measureText(n.text).width > room && px > 24 * u) g.font = style.font((px -= u));
    const way = route(width, n, beside, u, g.measureText(n.text).width / 2);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const stroke = (path: () => void): void => {
      for (const [color, wide] of style.rim ? ([[style.rim, 13], [style.ink, 5.5]] as const) : ([[style.ink, 5.5]] as const)) {
        g.strokeStyle = color;
        g.lineWidth = wide * u;
        g.beginPath();
        path();
        g.stroke();
      }
    };
    const drawn = out(n.t / 0.45);
    stroke(() => {
      g.moveTo(way.from[0], way.from[1]);
      for (let i = 1; i <= 48; i++) g.lineTo(...along(way.from, way.c1, way.c2, way.to, (drawn * i) / 48));
    });
    const head = out((n.t - 0.34) / 0.2);
    if (head > 0) {
      const heading = Math.atan2(way.to[1] - way.c2[1], way.to[0] - way.c2[0]);
      const len = 20 * u * head;
      stroke(() => {
        g.moveTo(way.to[0] - len * Math.cos(heading - 0.66), way.to[1] - len * Math.sin(heading - 0.66));
        g.lineTo(way.to[0], way.to[1]);
        g.lineTo(way.to[0] - len * Math.cos(heading + 0.66), way.to[1] - len * Math.sin(heading + 0.66));
      });
    }
    const words = out((n.t - 0.3) / 0.35);
    if (words > 0) {
      g.globalAlpha = n.alpha * words;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      const y = way.base + 10 * u * (1 - words);
      if (style.rim) {
        g.strokeStyle = style.rim;
        g.lineWidth = 9 * u;
        g.strokeText(n.text, way.x, y);
      }
      g.fillStyle = style.ink;
      g.fillText(n.text, way.x, y);
    }
    g.restore();
  }
}
