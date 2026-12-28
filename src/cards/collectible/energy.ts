/**
 * The twelve types of the immersive card, each with its own silhouette and sign, as flat dark seals
 * with a cream edge. Original drawings.
 */
type Ctx = CanvasRenderingContext2D;
type Point = [number, number];

const TAU = Math.PI * 2;
const SEAL = '#1d1c22';
const CREAM = '#f3e8cd';

const at = (x: number, y: number, r: number, a: number): Point => [x + Math.cos(a) * r, y + Math.sin(a) * r];
const ring = (n: number, x: number, y: number, r: number, turn = -Math.PI / 2): Point[] => [...Array(n)].map((_, i) => at(x, y, r, turn + (i * TAU) / n));
const poly = (g: Ctx, points: Point[]): void => {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
};
const line = (g: Ctx, ...points: Point[]): void => {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
};
const dot = (g: Ctx, x: number, y: number, r: number): void => {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
};

/** A four-pointed star, its waist as a share of its radius. */
export function sparkle(g: Ctx, x: number, y: number, r: number, waist: number): void {
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 2;
    if (!i) g.moveTo(...at(x, y, r, a));
    g.quadraticCurveTo(...at(x, y, r * waist * 1.4, a + Math.PI / 4), ...at(x, y, r, a + Math.PI / 2));
  }
  g.closePath();
}

function leaf(g: Ctx, x: number, y: number, len: number, wide: number, a: number): void {
  const tip = at(x, y, len, a);
  const [mx, my] = at(x, y, len * 0.5, a);
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(...at(mx, my, wide, a - Math.PI / 2), ...tip);
  g.quadraticCurveTo(...at(mx, my, wide, a + Math.PI / 2), x, y);
  g.fill();
}

interface Energy {
  label: string;
  frame: (x: number, y: number, r: number) => Point[];
  /** The sign, within radius `r` with a line `w` wide. */
  sign: (g: Ctx, x: number, y: number, r: number, w: number) => void;
  /** How far down of the middle the sign sits, as a share of its radius, and how small. */
  drop?: number;
  scale?: number;
}

const ENERGY_MAP = {
  light: {
    label: 'Light',
    frame: (x, y, r) => [...Array(48)].map((_, i) => at(x, y, i % 6 === 0 ? r * 0.86 : r * 1.02, (i / 48) * TAU - Math.PI / 2)),
    sign(g, x, y, r, w) {
      sparkle(g, x, y, r, 0.14);
      g.fill();
      g.lineWidth = w * 0.8;
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        line(g, at(x, y, r * 0.42, a), at(x, y, r * 0.74, a));
      }
    },
  },
  cycle: {
    label: 'Cycle',
    frame: (x, y, r) => ring(6, x, y, r * 1.06),
    sign(g, x, y, r) {
      for (const from of [0.15, Math.PI + 0.15]) {
        const end = from + 2.3;
        g.beginPath();
        g.arc(x, y, r * 0.72, from, end);
        g.stroke();
        poly(g, [at(x, y, r * 1.02, end), at(x, y, r * 0.72, end + 0.55), at(x, y, r * 0.42, end)]);
        g.fill();
      }
      dot(g, x, y, r * 0.18);
    },
  },
  stone: {
    label: 'Stone',
    frame: (x, y, r) => ring(5, x, y + r * 0.05, r * 1.08),
    drop: 0.06,
    sign(g, x, y, r) {
      poly(g, [[x, y - r * 0.9], [x + r * 0.46, y - r * 0.18], [x + r * 0.9, y + r * 0.62], [x - r * 0.9, y + r * 0.62], [x - r * 0.46, y - r * 0.18]]);
      g.stroke();
      line(g, [x, y - r * 0.9], [x - r * 0.08, y + r * 0.62]);
      line(g, [x - r * 0.46, y - r * 0.18], [x - r * 0.04, y + r * 0.1], [x + r * 0.46, y - r * 0.18]);
    },
  },
  flow: {
    label: 'Flow',
    frame: (x, y, r) => ring(4, x, y, r * 1.18),
    sign(g, x, y, r) {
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
  },
  ember: {
    label: 'Ember',
    frame: (x, y, r) => ([[-0.22, -1.08], [0.22, -1.08], [1.14, 0.52], [0.94, 0.86], [-0.94, 0.86], [-1.14, 0.52]] as Point[]).map(([px, py]) => [x + px * r, y + py * r]),
    drop: 0.3,
    scale: 0.88,
    // a brazier: bowl, foot and three embers
    sign(g, x, y, r) {
      g.beginPath();
      g.moveTo(x - r * 0.9, y + r * 0.05);
      g.lineTo(x + r * 0.9, y + r * 0.05);
      g.quadraticCurveTo(x + r * 0.62, y + r * 0.72, x, y + r * 0.72);
      g.quadraticCurveTo(x - r * 0.62, y + r * 0.72, x - r * 0.9, y + r * 0.05);
      g.fill();
      line(g, [x - r * 0.38, y + r * 0.94], [x + r * 0.38, y + r * 0.94]);
      for (const [dx, dy, s] of [[0, -0.58, 0.42], [-0.55, -0.3, 0.27], [0.55, -0.3, 0.27]]) {
        poly(g, [[x + dx * r, y + (dy - s) * r], [x + (dx + s * 0.72) * r, y + dy * r], [x + dx * r, y + (dy + s * 0.55) * r], [x + (dx - s * 0.72) * r, y + dy * r]]);
        g.fill();
      }
    },
  },
  sprout: {
    label: 'Sprout',
    frame: (x, y, r) => ([[-0.92, -0.92], [0.92, -0.92], [0.92, 0.1], [0.66, 0.66], [0, 1.12], [-0.66, 0.66], [-0.92, 0.1]] as Point[]).map(([px, py]) => [x + px * r, y + py * r]),
    sign(g, x, y, r) {
      line(g, [x, y + r * 0.85], [x, y - r * 0.05]);
      leaf(g, x, y + r * 0.12, r * 1.08, r * 0.62, -Math.PI * 0.79);
      leaf(g, x, y - r * 0.06, r * 1.08, r * 0.62, -Math.PI * 0.23);
      line(g, [x - r * 0.62, y + r * 0.85], [x + r * 0.62, y + r * 0.85]);
    },
  },
  frost: {
    label: 'Frost',
    frame: (x, y, r) => ring(8, x, y, r * 1.03, -Math.PI / 2 + Math.PI / 8),
    sign(g, x, y, r) {
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6 - Math.PI / 2;
        line(g, [x, y], at(x, y, r * 0.95, a));
        const [mx, my] = at(x, y, r * 0.58, a);
        line(g, at(mx, my, r * 0.3, a - 0.85), [mx, my], at(mx, my, r * 0.3, a + 0.85));
      }
    },
  },
  pulse: {
    label: 'Pulse',
    frame: (x, y, r) => ring(5, x, y - r * 0.05, r * 1.08, Math.PI / 2),
    drop: -0.08,
    sign(g, x, y, r) {
      line(g, [x - r * 0.98, y], [x - r * 0.5, y], [x - r * 0.22, y - r * 0.78], [x + r * 0.16, y + r * 0.72], [x + r * 0.46, y], [x + r * 0.98, y]);
    },
  },
  eclipse: {
    label: 'Eclipse',
    frame: (x, y, r) => ring(48, x, y, r * 0.99),
    sign(g, x, y, r) {
      g.beginPath();
      g.arc(x, y, r * 0.84, 0, TAU);
      g.stroke();
      dot(g, x + r * 0.24, y - r * 0.2, r * 0.52);
    },
  },
  wind: {
    label: 'Wind',
    frame: (x, y, r) => [...Array(96)].map((_, i) => at(x, y, r * (0.9 + 0.13 * Math.abs(Math.sin((i / 96) * Math.PI * 9))), (i / 96) * TAU - Math.PI / 2)),
    sign(g, x, y, r) {
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const k = i / 90;
        const p = at(x, y, r * (0.08 + 0.86 * k), k * TAU * 1.9 - Math.PI);
        if (i) g.lineTo(...p);
        else g.moveTo(...p);
      }
      g.stroke();
    },
  },
  code: {
    label: 'Code',
    frame: (x, y, r) => [...[...Array(15)].map((_, i) => at(x, y - r * 0.12, r * 0.9, Math.PI + (Math.PI * i) / 14)), [x + r * 0.9, y + r * 0.92], [x - r * 0.9, y + r * 0.92]],
    sign(g, x, y, r) {
      line(g, [x - r * 0.42, y - r * 0.52], [x - r * 0.95, y], [x - r * 0.42, y + r * 0.52]);
      line(g, [x + r * 0.42, y - r * 0.52], [x + r * 0.95, y], [x + r * 0.42, y + r * 0.52]);
      line(g, [x + r * 0.17, y - r * 0.74], [x - r * 0.17, y + r * 0.74]);
    },
  },
  forge: {
    label: 'Forge',
    frame: (x, y, r) => [...Array(8)].flatMap((_, i) => {
      const a = (i * TAU) / 8 - Math.PI / 2;
      return [at(x, y, r * 0.88, a - 0.34), at(x, y, r * 1.08, a - 0.2), at(x, y, r * 1.08, a + 0.2), at(x, y, r * 0.88, a + 0.34)];
    }),
    // an anvil
    sign(g, x, y, r) {
      poly(g, [[-0.98, -0.52], [0.9, -0.52], [0.9, -0.12], [0.36, 0.02], [0.24, 0.32], [0.66, 0.62], [0.66, 0.82], [-0.5, 0.82], [-0.5, 0.62], [-0.08, 0.32], [-0.18, -0.08], [-0.62, -0.18]].map(([px, py]) => [x + px * r, y + py * r] as Point));
      g.fill();
    },
  },
} satisfies Record<string, Energy>;

export type EnergyId = keyof typeof ENERGY_MAP;
const ENERGY: Record<EnergyId, Energy> = ENERGY_MAP;
export const ENERGY_IDS = Object.keys(ENERGY_MAP) as EnergyId[];
export const ENERGIES: { id: EnergyId; label: string }[] = ENERGY_IDS.map((id) => ({ id, label: ENERGY[id].label }));
export const isEnergy = (v: unknown): v is EnergyId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(ENERGY_MAP, v);

function plate(g: Ctx, outline: Point[], r: number): void {
  g.lineJoin = 'round';
  poly(g, outline);
  g.fillStyle = SEAL;
  g.fill();
  g.strokeStyle = CREAM;
  g.lineWidth = Math.max(1, r * 0.1);
  g.stroke();
}

/** A type's seal, `size` as a box; `any` is the cost that any type can pay, a ring of dots. */
export function energySeal(g: Ctx, x: number, y: number, size: number, kind: EnergyId | 'any'): void {
  const r = size * 0.58;
  g.save();
  if (kind === 'any') {
    plate(g, ENERGY.eclipse.frame(x, y, r), r);
    g.fillStyle = CREAM;
    for (let i = 0; i < 6; i++) dot(g, ...at(x, y, r * 0.5, (i * TAU) / 6 - Math.PI / 2), r * 0.13);
  } else {
    const e = ENERGY[kind];
    plate(g, e.frame(x, y, r), r);
    const small = size < 88;
    const s = r * (small ? 0.55 : 0.5);
    const w = r * (small ? 0.13 : 0.11);
    g.fillStyle = g.strokeStyle = CREAM;
    g.lineWidth = w;
    g.lineCap = 'round';
    e.sign(g, x, y + s * (e.drop ?? 0), s * (e.scale ?? 1), w);
  }
  g.restore();
}
