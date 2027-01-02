/**
 * Five theme colors taken from a picture: the light one for the page first, then the picture's other
 * main colors. The theme then moves any shade it must so that its text reads (theme.ts).
 */
import { fromOklch, mix, toOklch } from './color';

type Lab = [number, number, number];

const hexOf = (r: number, g: number, b: number): string => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const labOf = (hex: string): Lab => {
  const { l, c, h } = toOklch(hex);
  const a = (h * Math.PI) / 180;
  return [l, c * Math.cos(a), c * Math.sin(a)];
};

const apart = (a: Lab, b: Lab): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** How different two colors are to be counted as two. */
const SAME = 0.09;

interface Group {
  hex: string;
  lab: Lab;
  share: number;
}

/** The colors that make up `rgba` pixels, the commonest first; see-through pixels do not count. */
function groups(rgba: ArrayLike<number>): Group[] {
  // first by coarse steps of red, green and blue, each kept as the mean of what fell in it
  const bins = new Map<number, [number, number, number, number]>();
  let seen = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 200) continue;
    const key = (rgba[i] >> 4) * 256 + (rgba[i + 1] >> 4) * 16 + (rgba[i + 2] >> 4);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    bin[0] += rgba[i];
    bin[1] += rgba[i + 1];
    bin[2] += rgba[i + 2];
    bin[3]++;
    bins.set(key, bin);
    seen++;
  }
  const out: Group[] = [];
  for (const [r, g, b, n] of [...bins.values()].sort((a, b) => b[3] - a[3])) {
    const hex = hexOf(r / n, g / n, b / n);
    const lab = labOf(hex);
    const near = out.find((x) => apart(x.lab, lab) < SAME);
    if (near) near.share += n / seen;
    else out.push({ hex, lab, share: n / seen });
  }
  return out.sort((a, b) => b.share - a.share);
}

/** Five colors from a picture's pixels; null for a picture with nothing to take them from. */
export function paletteFromPixels(rgba: ArrayLike<number>): string[] | null {
  const found = groups(rgba);
  if (!found.length) return null;
  // what is vivid counts for more than its share of the pixels; a speck does not count
  const weight = (g: Group): number => Math.sqrt(g.share) * (0.4 + Math.min(0.25, Math.hypot(g.lab[1], g.lab[2])) * 4);
  const ranked = found.filter((g) => g.share >= 0.004).sort((a, b) => weight(b) - weight(a));
  if (!ranked.length) ranked.push(found[0]);
  const main = toOklch(ranked.reduce((a, b) => (Math.hypot(b.lab[1], b.lab[2]) * b.share > Math.hypot(a.lab[1], a.lab[2]) * a.share ? b : a)).hex);
  const light = ranked.filter((g) => g.lab[0] >= 0.87).sort((a, b) => b.lab[0] - a.lab[0])[0];
  const page = light?.hex ?? fromOklch(0.95, Math.min(0.045, main.c), main.h);
  const out = [page];
  const distinct = (hex: string): boolean => out.every((x) => apart(labOf(x), labOf(hex)) >= SAME);
  const take = (hex: string): void => {
    if (out.length < 5 && distinct(hex)) out.push(hex);
  };
  const dark = ranked.filter((g) => g.lab[0] <= 0.4)[0];
  for (const g of ranked) if (out.length < 3) take(g.hex);
  // a dark one of its own, for a card that stands out from the others
  take(dark?.hex ?? fromOklch(0.24, Math.min(0.05, main.c), main.h));
  for (const g of ranked) take(g.hex);
  // a picture of one or two colors: the rest are shades of its main one
  for (const [l, c] of [[0.72, 1], [0.52, 1], [0.85, 0.5], [0.36, 0.7], [0.62, 0.4]]) take(fromOklch(l, main.c * c, main.h));
  while (out.length < 5) out.push(mix(out[out.length - 1], '#808080', 0.25));
  return out;
}
