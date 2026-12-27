/**
 * The marks on the collectible cards: the creature types' round, colored marks (the same shapes as
 * the approved mockup), the dark seals of the spell and duel cards, the level stars and the set
 * marks. Original drawings, all in this file.
 */
export type IconKind = 'grass' | 'fire' | 'water' | 'lightning' | 'psychic' | 'fighting' | 'darkness' | 'metal' | 'colorless';
export type SealKind = 'light' | 'darkness' | 'earth' | 'water' | 'fire' | 'wind' | 'eclipse';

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

/** Each shape fills a circle of radius `r`; `ground` is the seal's own color, for holes. */
const GLYPHS: Record<SealKind, (g: Ctx, x: number, y: number, r: number, ground: string) => void> = {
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
  darkness(g, x, y, r, ground) {
    disc(g, x, y, r * 0.95);
    g.fillStyle = ground;
    disc(g, x + r * 0.5, y - r * 0.32, r * 0.74);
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
  eclipse(g, x, y, r) {
    g.lineWidth = r * 0.22;
    g.beginPath();
    g.arc(x, y, r * 0.84, 0, TAU);
    g.stroke();
    disc(g, x + r * 0.24, y - r * 0.2, r * 0.52);
  },
};

// ---- creature types -------------------------------------------------------------------------------
const CIRCLE = 'M50 4C75.4 4 96 24.6 96 50S75.4 96 50 96S4 75.4 4 50S24.6 4 50 4Z';
/** Eight teeth and a big hub. */
const GEAR = `M${[...Array(8)]
  .flatMap((_, i) => {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    return [[a - 0.3, 26], [a - 0.18, 38], [a + 0.18, 38], [a + 0.3, 26]].map(([t, r]) => `${(50 + Math.cos(t) * r).toFixed(1)} ${(50 + Math.sin(t) * r).toFixed(1)}`);
  })
  .join('L')}ZM50 38A12 12 0 1 0 50.01 38Z`;

/** One flat color and one bold glyph each, on a 100 x 100 grid. */
const ENERGY: Record<IconKind, { color: string; glyph?: string; path: string }> = {
  fire: { color: '#f4623c', path: 'M56 10C60 29 82 38 82 62C82 79 68 90 50 90C32 90 18 79 18 62C18 50 24 42 33 33C33 44 38 50 44 51C38 34 45 19 56 10Z' },
  water: { color: '#4bb4f0', path: 'M50 7C50 7 82 43 82 62C82 80 67.7 93 50 93C32.3 93 18 80 18 62C18 43 50 7 50 7ZM31 62C31 74 39 82 50 83C55 83 55 74 50 73.5C45 73 41 69 40.5 62C40 56 31 56 31 62Z' },
  grass: { color: '#66c56f', path: 'M43.5 84V55C23 57 9 42 9 18C31 16 46 27 50 42C54 27 69 16 91 18C91 42 77 57 56.5 55V84Z' },
  lightning: { color: '#ffc62b', path: 'M63 6L19 58H44L35 94L82 39H55Z' },
  psychic: { color: '#cd86de', path: 'M4 50C17 29 32 19 50 19S83 29 96 50C83 71 68 81 50 81S17 71 4 50ZM50 29A21 21 0 1 0 50.01 29ZM50 40A10 10 0 1 1 49.99 40Z' },
  fighting: { color: '#d8985f', path: 'M8 77L35 29L49 52L64 18L92 77Z' },
  darkness: { color: '#34343c', glyph: '#ffffff', path: 'M50 41C55 28 60 28 63 37C71 25 87 28 95 46C85 44 80 50 80 62C72 53 64 55 62 68C57 59 53 62 50 77C47 62 43 59 38 68C36 55 28 53 20 62C20 50 15 44 5 46C13 28 29 25 37 37C40 28 45 28 50 41Z' },
  metal: { color: '#c3cdd6', path: GEAR },
  colorless: { color: '#ffffff', path: 'M50 8C55 34 66 45 92 50C66 55 55 66 50 92C45 66 34 55 8 50C34 45 45 34 50 8Z' },
};

/** A creature type's mark, `d` across. */
export function energy(g: Ctx, kind: IconKind, cx: number, cy: number, d: number): void {
  const { color, glyph, path } = ENERGY[kind];
  g.save();
  g.translate(cx - d / 2, cy - d / 2);
  g.scale(d / 100, d / 100);
  const circle = new Path2D(CIRCLE);
  g.fillStyle = color;
  g.fill(circle);
  // a domed enamel face: lit from the top left, darker toward the lower edge
  const dome = g.createRadialGradient(36, 28, 4, 50, 52, 50);
  dome.addColorStop(0, 'rgba(255,255,255,0.55)');
  dome.addColorStop(0.55, 'rgba(255,255,255,0)');
  dome.addColorStop(0.8, 'rgba(0,0,0,0.04)');
  dome.addColorStop(1, 'rgba(0,0,0,0.34)');
  g.fillStyle = dome;
  g.fill(circle);
  g.strokeStyle = 'rgba(23,20,28,0.55)';
  g.lineWidth = 4;
  g.stroke(circle);
  // the glyph keeps a margin of the face color round it
  g.translate(50, 50);
  g.scale(0.86, 0.86);
  g.translate(-50, -50);
  // a lit edge under the glyph presses it into the enamel
  const shape = new Path2D(path);
  g.save();
  g.translate(0, 3);
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.fill(shape, 'evenodd');
  g.restore();
  g.fillStyle = glyph ?? '#17141c';
  g.fill(shape, 'evenodd');
  g.restore();
}

// ---- seals, stars and set marks ---------------------------------------------------------------------
const SEAL = '#1d1c22';
const FOIL = '#f3e8cd';
const ring = (n: number, x: number, y: number, r: number, from = -Math.PI / 2): Point[] => [...Array(n)].map((_, i) => at(x, y, r, from + (i * TAU) / n));
const FRAMES = {
  circle: (x: number, y: number, r: number): Point[] => ring(48, x, y, r * 0.99),
  gear: (x: number, y: number, r: number): Point[] =>
    [...Array(8)].flatMap((_, i) => {
      const a = (i * TAU) / 8 - Math.PI / 2;
      return [at(x, y, r * 0.88, a - 0.34), at(x, y, r * 1.08, a - 0.2), at(x, y, r * 1.08, a + 0.2), at(x, y, r * 0.88, a + 0.34)];
    }),
  scallop: (x: number, y: number, r: number): Point[] => [...Array(96)].map((_, i) => at(x, y, r * (0.9 + 0.13 * Math.abs(Math.sin((i / 96) * Math.PI * 9))), (i / 96) * TAU - Math.PI / 2)),
  octagon: (x: number, y: number, r: number): Point[] => ring(8, x, y, r * 1.03, -Math.PI / 2 + Math.PI / 8),
  hexagon: (x: number, y: number, r: number): Point[] => ring(6, x, y, r * 1.06),
  burst: (x: number, y: number, r: number): Point[] => [...Array(16)].map((_, i) => at(x, y, i % 2 ? r * 0.9 : r * 1.2, (i * TAU) / 16 - Math.PI / 2)),
};

/** A dark seal with a cream edge and glyph: the spell's mark, or the duel's attribute. */
export function seal(g: Ctx, x: number, y: number, size: number, frame: 'circle' | 'gear', kind: SealKind, face: string = SEAL, rim: string = FOIL): void {
  const r = size * 0.58;
  g.save();
  g.lineJoin = 'round';
  poly(g, FRAMES[frame](x, y, r));
  g.fillStyle = face;
  g.fill();
  g.strokeStyle = rim;
  g.lineWidth = Math.max(1, r * 0.1);
  g.stroke();
  g.fillStyle = rim;
  g.strokeStyle = rim;
  GLYPHS[kind](g, x, y, r * 0.55, face);
  g.restore();
}

/** The spell's elements, one for each card color, from the approved icon set: each has its own outline. */
export type ElementKind = 'light' | 'flow' | 'eclipse' | 'ember' | 'sprout' | 'cycle';

/** Which element a spell's card color stands for; following the theme, it is the cycle. */
export const elementOf = (color: string): ElementKind => ({ white: 'light', blue: 'flow', black: 'eclipse', red: 'ember', green: 'sprout' } as const)[color as 'white'] ?? 'cycle';

const OUTLINES: Record<ElementKind, (x: number, y: number, r: number) => Point[]> = {
  light: (x, y, r) => [...Array(48)].map((_, i) => at(x, y, i % 6 === 0 ? r * 0.86 : r * 1.02, (i / 48) * TAU - Math.PI / 2)),
  flow: (x, y, r) => ring(4, x, y, r * 1.18),
  eclipse: FRAMES.circle,
  ember: (x, y, r) => ([[-0.22, -1.08], [0.22, -1.08], [1.14, 0.52], [0.94, 0.86], [-0.94, 0.86], [-1.14, 0.52]] as Point[]).map(([px, py]) => [x + px * r, y + py * r]),
  sprout: (x, y, r) => ([[-0.92, -0.92], [0.92, -0.92], [0.92, 0.1], [0.66, 0.66], [0, 1.12], [-0.66, 0.66], [-0.92, 0.1]] as Point[]).map(([px, py]) => [x + px * r, y + py * r]),
  cycle: FRAMES.hexagon,
};

/** A filled outline of curves, its points given in radii from the middle. */
function curve(g: Ctx, x: number, y: number, r: number, start: Point, parts: Point[][]): void {
  const p = ([px, py]: Point): Point => [x + px * r, y + py * r];
  g.beginPath();
  g.moveTo(...p(start));
  for (const [a, b, c] of parts) g.bezierCurveTo(...p(a), ...p(b), ...p(c));
  g.closePath();
  g.fill();
}

/** The signs inside, drawn within radius `r` with a line `w` wide. */
const SIGNS: Record<ElementKind, (g: Ctx, x: number, y: number, r: number, w: number, face: string) => void> = {
  light(g, x, y, r, w) {
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 - Math.PI / 2;
      if (!i) g.moveTo(...at(x, y, r, a));
      g.quadraticCurveTo(...at(x, y, r * 0.2, a + Math.PI / 4), ...at(x, y, r, a + Math.PI / 2));
    }
    g.fill();
    g.lineWidth = w * 0.8;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      g.beginPath();
      g.moveTo(...at(x, y, r * 0.42, a));
      g.lineTo(...at(x, y, r * 0.74, a));
      g.stroke();
    }
  },
  // three waves
  flow(g, x, y, r) {
    for (const i of [-1, 0, 1]) {
      const yy = y + i * r * 0.52;
      const half = r * (i === 0 ? 0.92 : 0.72);
      g.beginPath();
      g.moveTo(x - half, yy);
      g.bezierCurveTo(x - half * 0.5, yy - r * 0.44, x - half * 0.15, yy - r * 0.12, x, yy);
      g.bezierCurveTo(x + half * 0.15, yy + r * 0.12, x + half * 0.5, yy + r * 0.44, x + half, yy);
      g.stroke();
    }
  },
  eclipse(g, x, y, r) {
    g.beginPath();
    g.arc(x, y, r * 0.84, 0, TAU);
    g.stroke();
    disc(g, x + r * 0.24, y - r * 0.2, r * 0.52);
  },
  // a flame with a drop at its heart, cut out in the seal's face color
  ember(g, x, y, r, _w, face) {
    const rim = g.fillStyle;
    curve(g, x, y, r, [0.1, -1.2], [
      [[0.2, -0.65], [0.88, -0.32], [0.88, 0.3]], [[0.88, 0.82], [0.48, 1.1], [0, 1.1]], [[-0.48, 1.1], [-0.88, 0.82], [-0.88, 0.3]],
      [[-0.88, -0.02], [-0.72, -0.34], [-0.5, -0.56]], [[-0.46, -0.28], [-0.34, -0.1], [-0.14, -0.06]], [[-0.36, -0.52], [-0.22, -0.96], [0.1, -1.2]]]);
    g.fillStyle = face;
    curve(g, x, y, r, [0.04, 0.02], [
      [[0.34, 0.32], [0.44, 0.48], [0.44, 0.66]], [[0.44, 0.9], [0.24, 1.02], [0, 1.02]], [[-0.24, 1.02], [-0.44, 0.9], [-0.44, 0.66]],
      [[-0.44, 0.42], [-0.18, 0.26], [0.04, 0.02]]]);
    g.fillStyle = rim;
  },
  sprout(g, x, y, r) {
    g.beginPath();
    g.moveTo(x, y + r * 0.85);
    g.lineTo(x, y - r * 0.05);
    g.moveTo(x - r * 0.62, y + r * 0.85);
    g.lineTo(x + r * 0.62, y + r * 0.85);
    g.stroke();
    leaf(g, x, y + r * 0.12, r * 1.08, r * 0.62, -Math.PI * 0.79);
    leaf(g, x, y - r * 0.06, r * 1.08, r * 0.62, -Math.PI * 0.23);
  },
  // two arrows going round
  cycle(g, x, y, r) {
    for (const from of [0.15, Math.PI + 0.15]) {
      const end = from + 2.3;
      g.beginPath();
      g.arc(x, y, r * 0.72, from, end);
      g.stroke();
      poly(g, [at(x, y, r * 1.02, end), at(x, y, r * 0.72, end + 0.55), at(x, y, r * 0.42, end)]);
      g.fill();
    }
    disc(g, x, y, r * 0.18);
  },
};

/** An element's seal beside a spell's cost, `size` as a box, its face and its sign's color given. */
export function element(g: Ctx, x: number, y: number, size: number, kind: ElementKind, face: string, rim: string): void {
  const r = size * 0.58;
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  poly(g, OUTLINES[kind](x, y, r));
  g.fillStyle = face;
  g.fill();
  g.strokeStyle = rim;
  g.lineWidth = Math.max(1, r * 0.1);
  g.stroke();
  g.fillStyle = rim;
  g.lineWidth = r * 0.13;
  // the triangle's middle is below the box's
  if (kind === 'ember') SIGNS.ember(g, x, y + r * 0.13, r * 0.62, r * 0.13, face);
  else SIGNS[kind](g, x, y, r * 0.55, r * 0.13, face);
  g.restore();
}

/** One star of a duel card's level. */
export function levelStar(g: Ctx, x: number, y: number, r: number): void {
  g.save();
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  gr.addColorStop(0, '#ff8a4a');
  gr.addColorStop(1, '#a3240f');
  g.fillStyle = gr;
  disc(g, x, y, r);
  g.fillStyle = '#ffe27a';
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 - Math.PI / 2;
    if (!i) g.moveTo(...at(x, y, r * 0.88, a));
    g.quadraticCurveTo(...at(x, y, r * 0.27, a + Math.PI / 4), ...at(x, y, r * 0.88, a + Math.PI / 2));
  }
  g.fill();
  g.restore();
}

const SET_MARKS = {
  creature: { frame: 'scallop', metal: ['#fbe9a6', '#b98a24'], leaves: 4 },
  duel: { frame: 'hexagon', metal: ['#f0c39a', '#a9683a'], leaves: 2 },
  foil: { frame: 'burst', metal: ['#8ff0e0', '#b9a5ff', '#ff9fcf', '#ffe08a'], leaves: 0 },
} as const;

/** The set's mark by the card's number, one for each kind: a small metal shape with leaves on it. */
export function setMark(g: Ctx, x: number, y: number, r: number, model: keyof typeof SET_MARKS): void {
  const mark = SET_MARKS[model];
  g.save();
  const gr = g.createLinearGradient(x - r, y - r, x + r, y + r);
  mark.metal.forEach((c, i) => gr.addColorStop(i / (mark.metal.length - 1), c));
  g.lineJoin = 'round';
  poly(g, FRAMES[mark.frame](x, y, r));
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = SEAL;
  g.lineWidth = Math.max(1, r * 0.1);
  g.stroke();
  const k = r * 0.76;
  g.fillStyle = SEAL;
  if (mark.leaves === 0) {
    // a crown, for the foil card
    poly(g, ([[-0.72, 0.36], [-0.84, -0.48], [-0.34, -0.1], [0, -0.72], [0.34, -0.1], [0.84, -0.48], [0.72, 0.36]] as Point[]).map(([px, py]) => [x + px * k, y + py * k]));
    g.fill();
    g.fillRect(x - k * 0.72, y + k * 0.48, k * 1.44, k * 0.2);
  } else if (mark.leaves === 4) for (let i = 0; i < 4; i++) leaf(g, x, y, k * 0.92, k * 0.6, Math.PI / 4 + (i * Math.PI) / 2);
  else for (const d of [-1, 1]) leaf(g, x, y + k * 0.45, k * 0.98, k * 0.56, -Math.PI / 2 + d * 0.62);
  g.restore();
}

/** The spell's set symbol, a fan of three cards, on a grid of 100: one card, turned round a pivot. */
const FAN = { card: { x: 33, y: 18, w: 34, h: 50, r: 6 }, pivot: [50, 90], turns: [-32, 0, 32], pip: [[50, 31], [59, 43], [50, 55], [41, 43]] as Point[] };

export function cardFan(g: Ctx, x: number, y: number): void {
  // about 83px across on a 1200px card
  const k = 0.832;
  const { card, pivot, turns, pip } = FAN;
  g.save();
  g.translate(x - 50 * k, y - 52 * k);
  g.scale(k, k);
  g.lineJoin = 'round';
  const each = (angles: number[], draw: () => void): void => {
    for (const a of angles) {
      g.save();
      g.translate(pivot[0], pivot[1]);
      g.rotate((a * Math.PI) / 180);
      g.translate(-pivot[0], -pivot[1]);
      g.beginPath();
      g.roundRect(card.x, card.y, card.w, card.h, card.r);
      draw();
      g.restore();
    }
  };
  // a light halo first, so the symbol also reads on the dark bars
  each(turns, () => {
    g.strokeStyle = 'rgba(255,255,255,0.92)';
    g.lineWidth = 13;
    g.stroke();
  });
  const metal = g.createLinearGradient(card.x, card.y, card.x + card.w, card.y + card.h);
  metal.addColorStop(0, '#f5faff');
  metal.addColorStop(1, '#86a9cc');
  each(turns, () => {
    g.fillStyle = metal;
    g.fill();
    g.strokeStyle = '#1b1712';
    g.lineWidth = 5.5;
    g.stroke();
  });
  // the dark diamond is on the front card alone
  each([turns[2]], () => {
    g.beginPath();
    pip.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
    g.fillStyle = '#1b1712';
    g.fill();
  });
  g.restore();
}
