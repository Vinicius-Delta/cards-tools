/**
 * Lit materials for the impact card's ornaments: every surface is a height field under one light,
 * from above and to the left, and each badge is a picture computed point by point. All of it is slow
 * enough that the callers keep what they draw.
 */
type Ctx = CanvasRenderingContext2D;
export type Rgb = [number, number, number];
/** A surface's color from its normal (n) and where the point is, in card units. */
export type Material = (nx: number, ny: number, nz: number, x: number, y: number) => number[];

const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const norm = (x: number, y: number, z: number): Rgb => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
const L = norm(-0.5, -0.68, 0.54);
const HALF_WAY = norm(L[0], L[1], L[2] + 1);
const hash = (x: number, y: number): number => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(xi, yi), hash(xi + 1, yi), u), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
const fbm = (x: number, y: number, octaves = 4): number => {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < octaves; i++, a *= 0.5) {
    s += a * noise(x, y);
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
  }
  return s / (1 - 0.5 ** octaves);
};
const lit = (nx: number, ny: number, nz: number): number => Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
const shine = (nx: number, ny: number, nz: number, power: number): number => Math.max(0, nx * HALF_WAY[0] + ny * HALF_WAY[1] + nz * HALF_WAY[2]) ** power;

/** Polished metal: it shows a sky above, a dark floor below and a bright horizon. */
export const metal = (base: Rgb, brush = 0.1): Material => (nx, ny, nz, x, y) => {
  const up = -(2 * nz * ny);
  const side = 2 * nz * nx;
  const env = mix(0.28, 1.08, smooth(-0.55, 0.65, up)) + 0.55 * Math.exp(-(((up + 0.28) / 0.09) ** 2)) + 0.3 * Math.exp(-(((side + 0.62) / 0.12) ** 2));
  const grain = 1 + brush * (noise(x * 0.9 + y * 0.9, (x - y) * 0.06) - 0.5) * 2;
  const s = shine(nx, ny, nz, 46) * 235;
  return [base[0] * env * grain + s, base[1] * env * grain + s, base[2] * env * grain + s];
};
/** Glazed enamel: deep color from `y0` to `y1`, a wet highlight. */
export const enamel = (top: Rgb, bottom: Rgb, y0: number, y1: number): Material => (nx, ny, nz, _x, y) => {
  const t = clamp((y - y0) / (y1 - y0));
  const d = 0.5 + 0.68 * lit(nx, ny, nz);
  const s = shine(nx, ny, nz, 70) * 210 + (1 - nz) ** 2 * 60;
  return [0, 1, 2].map((k) => mix(top[k], bottom[k], t) * d + s);
};
/** Lettering metal: a hand-set horizon, light above, a hard line and a warm reflection below. */
export const gilt = (stops: [number, Rgb][], y0: number, y1: number): Material => (nx, ny, nz, _x, y) => {
  const t = clamp((y - y0) / (y1 - y0));
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const [a, ca] = stops[i];
  const [b, cb] = stops[i + 1];
  const u = clamp((t - a) / (b - a));
  const d = 0.62 + 0.62 * lit(nx, ny, nz);
  const s = shine(nx, ny, nz, 40) * 190;
  return [0, 1, 2].map((k) => mix(ca[k], cb[k], u) * d + s);
};

const newCanvas = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
};

/** Squared distances along one line, to the nearest point outside the shape. */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}
/** How far inside the shape each point of its picture is. */
function distance(alpha: Uint8ClampedArray, w: number, h: number): Float64Array {
  const g = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = alpha[i * 4 + 3] > 127 ? 1e12 : 0;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const z = new Float64Array(n + 1);
  const v = new Int32Array(n);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(d[x]);
  }
  return g;
}

/**
 * `shape` (filled, in card units) as a lit solid, on a canvas the size of `box`: `bevel` is how far
 * in from its edge the surface rounds up.
 */
export function relief(box: [x: number, y: number, w: number, h: number], bevel: number, mat: Material, shape: (g: Ctx) => void): HTMLCanvasElement {
  const [bx, by, bw, bh] = box;
  const w = Math.ceil(bw);
  const h = Math.ceil(bh);
  const [, q] = newCanvas(w, h);
  q.translate(-bx, -by);
  q.fillStyle = '#fff';
  q.strokeStyle = '#fff';
  shape(q);
  const img = q.getImageData(0, 0, w, h);
  const px = img.data;
  const dist = distance(px, w, h);
  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const t = clamp((dist[i] - 0.5) / bevel);
    height[i] = Math.sqrt(t * (2 - t)) * bevel * 0.8;
  }
  // soften the creases the pixel grid leaves in the height field
  const tmp = new Float32Array(w * h);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) tmp[y * w + x] = (height[y * w + Math.max(0, x - 1)] + height[y * w + x] + height[y * w + Math.min(w - 1, x + 1)]) / 3;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) height[y * w + x] = (tmp[Math.max(0, y - 1) * w + x] + tmp[y * w + x] + tmp[Math.min(h - 1, y + 1) * w + x]) / 3;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!px[i * 4 + 3]) continue;
      const dx = (height[y * w + Math.min(w - 1, x + 1)] - height[y * w + Math.max(0, x - 1)]) / 2;
      const dy = (height[Math.min(h - 1, y + 1) * w + x] - height[Math.max(0, y - 1) * w + x]) / 2;
      const n = norm(-dx, -dy, 1);
      const rgb = mat(n[0], n[1], n[2], x + bx, y + by);
      px[i * 4] = rgb[0];
      px[i * 4 + 1] = rgb[1];
      px[i * 4 + 2] = rgb[2];
    }
  const [out, o] = newCanvas(w, h);
  o.putImageData(img, 0, 0);
  return out;
}

/** Writes one computed point over the picture. */
function put(px: Uint8ClampedArray, o: number, rgb: number[] | null, alpha: number): void {
  if (!rgb || alpha <= 0.003) return;
  px[o] = rgb[0];
  px[o + 1] = rgb[1];
  px[o + 2] = rgb[2];
  px[o + 3] = clamp(alpha) * 255;
}

/** The cost's badge: a sphere of liquid energy held in a double metal ring of radius `r`, at time `t`. */
export function orb(r: number, t = 0): HTMLCanvasElement {
  const size = Math.ceil(r * 3);
  const [canvas, g] = newCanvas(size, size);
  const img = g.createImageData(size, size);
  const px = img.data;
  const ramp: Rgb[] = [[4, 10, 52], [10, 70, 190], [40, 190, 255], [225, 252, 255]];
  const color = (u: number): number[] => {
    const s = clamp(u) * 2.999;
    const i = Math.floor(s);
    return [0, 1, 2].map((k) => mix(ramp[i][k], ramp[i + 1][k], s - i));
  };
  const ringMetal = metal([112, 178, 255], 0);
  const glow = ramp[2];
  const inner = r * 0.82;
  const c = size / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      let rgb: number[] | null = null;
      let alpha = 0;
      if (d > r - 1) {
        // wisps of energy leaking past the ring
        const w = fbm(Math.cos(a) * 3.1 + (d / r) * 2.2 - t * 1.4, Math.sin(a) * 3.1 - t * 0.6);
        const k = Math.exp(-(d - r) / (r * 0.18)) * clamp((w - 0.3) * 3);
        rgb = color(0.55 + w * 0.5);
        alpha = clamp(k * 1.5) * smooth(c, r * 1.2, d);
      }
      if (d <= r + 0.7) {
        const cover = clamp(r + 0.7 - d);
        let col: number[];
        if (d >= inner) {
          // two rounded metal rings with a dark gap
          const u = (d - inner) / (r - inner);
          const q = clamp(u > 0.4 ? (u - 0.7) / 0.3 : (u - 0.18) / 0.2, -1, 1);
          col = ringMetal(...norm((q * dx) / d, (q * dy) / d, Math.sqrt(Math.max(0.05, 1 - q * q))), x, y);
          if (u > 0.36 && u < 0.43) col = [190, 240, 255];
          if (u > 0.93 || u < 0.03) col = [10, 16, 58];
        } else {
          const nx = dx / inner;
          const ny = dy / inner;
          const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
          const sx = nx / (nz + 0.75);
          const sy = ny / (nz + 0.75);
          const q1 = fbm(sx * 2.3 + t * 0.7, sy * 2.3);
          const q2 = fbm(sx * 2.3 + q1 * 3.4, sy * 2.3 - q1 * 2.6 - t * 0.5, 5);
          const thread = (1 - Math.abs(q2 * 2 - 1)) ** 9;
          const depth = (1 - nz) ** 1.6;
          col = color(0.12 + (q2 - 0.3) * 1.15 + depth * 0.55 + thread * 0.45);
          // the glass: a bright reflection above, to the left, and light gathered along the bottom
          const hi = Math.exp(-(((nx + 0.38) / 0.3) ** 2) - ((ny + 0.52) / 0.17) ** 2);
          const dot = Math.exp(-(((nx + 0.46) / 0.075) ** 2) - ((ny + 0.36) / 0.075) ** 2);
          const low = Math.exp(-(((Math.hypot(nx, ny) - 0.84) / 0.075) ** 2)) * smooth(0.15, 0.8, ny);
          const lip = smooth(0.86, 1, Math.hypot(nx, ny));
          col = col.map((v, k) => (v + hi * 190 + dot * 255 + low * glow[k] * 0.9) * (1 - 0.6 * lip));
        }
        const under = alpha;
        rgb = [0, 1, 2].map((k) => mix(rgb ? rgb[k] : col[k], col[k], cover));
        alpha = Math.max(under, cover);
      }
      put(px, (y * size + x) * 4, rgb, alpha);
    }
  g.putImageData(img, 0, 0);
  return canvas;
}

/** The power's badge: a molten hexagonal stone, six cut faces and a table, in a heavy metal rim. */
export function ember(r: number, t = 0): HTMLCanvasElement {
  const size = Math.ceil(r * 3);
  const [canvas, g] = newCanvas(size, size);
  const img = g.createImageData(size, size);
  const px = img.data;
  const c = size / 2;
  const rim = metal([255, 186, 88], 0.07);
  const inradius = r * 0.866;
  // pointed at the top and the bottom
  const sides = [0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      let d = -1e9;
      let side = 0;
      for (let i = 0; i < 6; i++) {
        const out = dx * sides[i][0] + dy * sides[i][1] - inradius;
        if (out > d) {
          d = out;
          side = i;
        }
      }
      let rgb: number[] | null = null;
      let alpha = 0;
      if (d > -1) {
        const a = Math.atan2(dy, dx);
        const w = fbm(Math.cos(a) * 3.4 + (d / r) * 2.4, Math.sin(a) * 3.4 - (d / r) * 1.6 - t * 1.7);
        alpha = clamp(Math.exp(-Math.max(0, d) / (r * 0.15)) * clamp((w - 0.36) * 2.7) * 1.15) * smooth(c, r * 1.15, Math.hypot(dx, dy));
        rgb = [255, 90 + w * 150, 20 + w * 40];
      }
      if (d <= 0.7) {
        const cover = clamp(0.7 - d);
        const depth = -d / r;
        const sa = (side * Math.PI) / 3;
        let col: number[];
        if (depth < 0.17) {
          // the rim: rounded across its width, a crease at each corner
          const q = clamp(1 - (depth / 0.17) * 2, -1, 1);
          col = rim(...norm(q * Math.cos(sa), q * Math.sin(sa), Math.sqrt(Math.max(0.08, 1 - q * q))), x, y);
          if (depth < 0.016 || depth > 0.155) col = [60, 14, 8];
        } else {
          const table = -d > r * 0.4;
          const n = table ? norm(-0.06, -0.1, 1) : norm(Math.cos(sa) * 0.7, Math.sin(sa) * 0.7, 0.72);
          const q1 = fbm((dx / r) * 2.4 + t * 0.5, (dy / r) * 2.4 - t * 0.8);
          const q2 = fbm((dx / r) * 3.1 + q1 * 2.8, (dy / r) * 3.1 + q1 * 1.7 - t, 5);
          const vein = (1 - Math.abs(q2 * 2 - 1)) ** 6;
          const heat = clamp(0.5 + (q2 - 0.5) * 1.5 + (table ? 0.04 : -0.06) + (dy / r) * 0.18);
          const shade = 0.52 + 0.74 * lit(...n);
          const gleam = shine(...n, 30) * 190;
          col = [mix(170, 255, heat) * shade + vein * 80, mix(34, 138, heat) * shade + vein * 84, mix(10, 6, heat) * shade + vein * 30].map((v) => v + gleam);
          // the edges between the cut faces catch the light
          const ang = Math.atan2(dy, dx) / (Math.PI / 3);
          const corner = Math.abs(ang - Math.floor(ang) - 0.5) * (Math.PI / 3) * Math.hypot(dx, dy);
          if ((!table && corner < r * 0.016) || Math.abs(-d - r * 0.4) < r * 0.014) col = col.map((v, k) => v + [120, 120, 70][k]);
        }
        const under = alpha;
        rgb = [0, 1, 2].map((k) => mix(rgb ? rgb[k] : col[k], col[k], cover));
        alpha = Math.max(under, cover);
      }
      put(px, (y * size + x) * 4, rgb, alpha);
    }
  g.putImageData(img, 0, 0);
  return canvas;
}

/** Metallic foil: a film to lay over the card (brushed bands, grain, a faint drift of hue) and its glints. */
export function leaf(w: number, h: number, ax: number, ay: number, cell = 2): { film: HTMLCanvasElement; glint: HTMLCanvasElement } {
  const [film, a] = newCanvas(w, h);
  const [glint, b] = newCanvas(w, h);
  const ia = a.createImageData(w, h);
  const ib = b.createImageData(w, h);
  const gauss = (v: number): number => Math.exp(-v * v);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = (0.79 * x) / w + (0.52 * y) / h - 0.69 + 0.93 * ax - 0.42 * ay;
      const band = gauss(v * 4.6) + 0.8 * gauss((v - 0.52) * 7) + 0.8 * gauss((v + 0.5) * 7);
      const edge = gauss((v - 0.15) * 30) + 0.6 * gauss((v + 0.36) * 36);
      const speck = hash(Math.floor(x / cell), Math.floor(y / cell));
      const brush = noise(((x - y) * 0.45) / cell, (x + y) * 0.016) - 0.5;
      const base = 126 + 50 * band - 30 * gauss((v - 0.26) * 8) - 30 * gauss((v + 0.24) * 8) + (speck - 0.5) * 16 + brush * 22;
      const o = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) ia.data[o + k] = base + 17 * Math.cos(v * 8 + [0, 2.09, 4.19][k]);
      ia.data[o + 3] = 255;
      const fleck = speck > 0.988 ? (speck - 0.988) * 80 * (0.08 + band) : 0;
      const g1 = clamp(0.13 * band + 0.42 * edge + fleck);
      ib.data[o] = 255 * g1;
      ib.data[o + 1] = 252 * g1;
      ib.data[o + 2] = 244 * g1;
      ib.data[o + 3] = 255;
    }
  a.putImageData(ia, 0, 0);
  b.putImageData(ib, 0, 0);
  return { film, glint };
}
