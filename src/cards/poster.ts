/**
 * A poster: a giant headline on a flat color, a picture standing on a band of a second color and one
 * line in the band. The picture has its own place under or beside the headline, so it never covers a
 * letter. A fixed layout, without blocks.
 */
import type { FaceTheme } from '../engine/types';
import { BRAND_SIZE, easeOutBack, easeOutCubic, ellipsize, fitText, NUMBER_SIZE, win, wrapLines } from './kit';
import { frameOf, loadPicture, type Picture, type Still } from './picture';
import { LETTERINGS, type Lettering } from './poster-fonts';
import type { CardType, FaceContext } from './types';

const letteringOf = (v: unknown): Lettering => (typeof v === 'string' && Object.hasOwn(LETTERINGS, v) ? (v as Lettering) : 'condensed');

export interface PosterData {
  title: string;
  lettering: string;
  tag: string;
  bottomLine: string;
  image: string;
  /** The color set of the band, by name; '' takes the one after the card's. */
  bottomColor: string;
  kicker: string;
  line: string;
  /** Filled in by `cardSpec`: the band's colors. */
  band?: FaceTheme;
}

const SIDE = 72;
const TITLE_TOP = 190;
/** Kept clear between the headline's letters and the picture. */
const CLEAR = 40;
/** The smallest the headline is set before it is cut. */
const LEAST = 80;
const MOST_LINES = 4;
/** How much smaller the headline may get so that typed lines stay whole. */
const KEEP_BREAKS = 0.72;
const TAG_FILL = '#fff8ea';
const TAG_INK = '#1d1a2e';

interface Headline {
  size: number;
  lines: string[];
  /** Baseline of the first line, from the top of the block. */
  first: number;
  step: number;
  height: number;
  width: number;
  cut: boolean;
}

/** The headline as large as it goes into `maxW` x `maxH`; line breaks typed into it are kept. */
function fitHeadline(ctx: CanvasRenderingContext2D, text: string, lettering: Lettering, maxW: number, maxH: number): Headline {
  const { family, lead, most } = LETTERINGS[lettering];
  const typed = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const font = (size: number): string => `400 ${size}px "${family}", Impact, sans-serif`;
  const set = (size: number, lines: string[], cut: boolean): Headline => {
    ctx.font = font(size);
    const step = Math.round(size * lead);
    // measured from the letters themselves: nothing under them may be covered
    const top = lines.length ? ctx.measureText(lines[0]).actualBoundingBoxAscent : 0;
    const foot = lines.length ? ctx.measureText(lines[lines.length - 1]).actualBoundingBoxDescent : 0;
    return {
      size,
      lines,
      first: top,
      step,
      height: top + (lines.length - 1) * step + foot,
      width: Math.max(0, ...lines.map((l) => ctx.measureText(l).width)),
      cut,
    };
  };
  // the sizes tried are most, most - 4, ...; whatever fits at one of them fits at every smaller one
  const sizeAt = (i: number): number => most - 4 * i;
  const smallest = Math.floor((most - LEAST) / 4);
  const at = (i: number): Headline | null => {
    ctx.font = font(sizeAt(i));
    const lines = typed.flatMap((l) => wrapLines(ctx, l, maxW));
    if (lines.length > Math.max(MOST_LINES, typed.length) || lines.some((l) => ctx.measureText(l).width > maxW)) return null;
    const block = set(sizeAt(i), lines, false);
    return block.height <= maxH ? block : null;
  };
  /** The largest size from `low` to `high` that passes, when `high` does. */
  const largest = (low: number, high: number, found: Headline, passes: (b: Headline) => boolean): Headline => {
    while (low < high) {
      const mid = (low + high) >> 1;
      const block = at(mid);
      if (block && passes(block)) [high, found] = [mid, block];
      else low = mid + 1;
    }
    return found;
  };
  // a text too long for the smallest size is known at once: the counters try many of those
  const floor = at(smallest);
  if (floor) {
    const best = largest(0, smallest, floor, () => true);
    // a little smaller is better than breaking a line that was typed
    const whole = (b: Headline): boolean => b.lines.length === typed.length;
    if (typed.length < 2 || whole(best)) return best;
    const last = Math.min(smallest, Math.floor((most - best.size * KEEP_BREAKS) / 4));
    const kept = at(last);
    return kept && whole(kept) ? largest((most - best.size) / 4 + 1, last, kept, whole) : best;
  }
  ctx.font = font(LEAST);
  const all = typed.flatMap((l) => wrapLines(ctx, l, maxW));
  const room = Math.max(1, Math.floor((maxH - LEAST) / Math.round(LEAST * lead)) + 1);
  const lines = all.slice(0, Math.min(room, all.length)).map((l, i, a) => ellipsize(ctx, i === a.length - 1 && a.length < all.length ? `${l}…` : l, maxW));
  return set(LEAST, lines, true);
}

/** Where everything goes on a face of this size, and what of the words does not fit. */
export function layPoster(fc: FaceContext, d: PosterData) {
  const { ctx, w, h } = fc;
  const wide = w > h;
  const band = { y: h - Math.round(h * 0.22), h: Math.round(h * 0.22) };
  const art = !!d.image;
  const column = wide && art ? Math.round(w * 0.56) - SIDE : w - 2 * SIDE;
  const room = band.y - TITLE_TOP - (wide ? CLEAR : 80);
  const headline = fitHeadline(ctx, d.title, letteringOf(d.lettering), column, art && !wide ? Math.round((band.y - TITLE_TOP) * 0.5) : room);
  // beside the headline on a wide card, under it otherwise: never over it
  const top = wide ? 150 : TITLE_TOP + Math.ceil(headline.height) + CLEAR;
  const left = wide ? SIDE + column + CLEAR : SIDE;
  const box = art ? { x: left, y: top, w: w - SIDE - left, h: band.y + 24 - top } : null;
  const titleY = !wide && !art ? Math.round(TITLE_TOP + (room - headline.height) / 2) : TITLE_TOP;
  const bottom = fitText(ctx, d.bottomLine, { maxW: w - 2 * SIDE, maxLines: 2, size: 58 * fc.type.k, minSize: 44 * fc.type.k, font: (s) => fc.type.body(700, s) });
  return { wide, band, headline, titleY, box, bottom };
}

interface Prepared {
  picture: Picture;
  /** The part of it that holds anything, as shares of its size: see-through edges are left out. */
  crop: { x: number; y: number; w: number; h: number };
}

/** Reading a picture's pixels is worth doing once: it is asked for again at every edit of the card. */
const crops = new WeakMap<Still, Prepared['crop']>();

/** The part of a picture that is not see-through. */
function cropOf(still: Still): Prepared['crop'] {
  let crop = crops.get(still);
  if (!crop) crops.set(still, (crop = scan(still)));
  return crop;
}

function scan(still: Still): Prepared['crop'] {
  const k = Math.min(1, 256 / Math.max(still.width, still.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(still.width * k));
  canvas.height = Math.max(1, Math.round(still.height * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(still, 0, 0, canvas.width, canvas.height);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let [left, top, right, bottom] = [canvas.width, canvas.height, -1, -1];
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (px[(y * canvas.width + x) * 4 + 3] <= 12) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right < 0) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: left / canvas.width, y: top / canvas.height, w: (right + 1 - left) / canvas.width, h: (bottom + 1 - top) / canvas.height };
}

export const poster: CardType<PosterData> = {
  id: 'poster',
  label: 'Poster',
  fields: [
    { key: 'title', label: 'Headline', kind: 'multiline', hint: 'Each line you type stays a line.' },
    { key: 'lettering', label: 'Lettering', kind: 'select', options: Object.keys(LETTERINGS), optionLabels: Object.values(LETTERINGS).map((l) => l.label), segmented: true },
    { key: 'tag', label: 'Tag', kind: 'text' },
    { key: 'bottomLine', label: 'Bottom line', kind: 'text' },
    { key: 'image', label: 'Picture (transparent PNG)', kind: 'image' },
    { key: 'bottomColor', label: 'Bottom color', kind: 'text' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { title: 'Big\nnews', lettering: 'condensed', tag: 'Case 01', bottomLine: 'One line that says what changed', image: '', bottomColor: '', kicker: '', line: '' },
  duration: () => 1.8,
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  async prepare(d): Promise<Prepared | null> {
    if (!d.image) return null;
    // a missing or broken file leaves the headline alone, not a failed render
    const picture = await loadPicture(d.image).catch(() => null);
    if (!picture) return null;
    const still = frameOf(picture);
    // an animation may move anywhere on its canvas, so all of it is kept
    return { picture, crop: still === picture ? cropOf(still) : { x: 0, y: 0, w: 1, h: 1 } };
  },
  draw(fc, d, prepared, t) {
    const { ctx, w, h, theme } = fc;
    const colors = d.band ?? theme;
    const art = prepared as Prepared | null;
    // a picture that cannot be read is laid out as none
    const plan = layPoster(fc, art ? d : { ...d, image: '' });
    ctx.fillStyle = theme.top;
    ctx.fillRect(0, 0, w, h);
    const rise = easeOutCubic(win(t, 0, 0.5));
    ctx.fillStyle = colors.top;
    ctx.fillRect(0, plan.band.y + (1 - rise) * plan.band.h, w, plan.band.h);

    ctx.textBaseline = 'alphabetic';
    const { headline, wide } = plan;
    ctx.textAlign = wide ? 'left' : 'center';
    ctx.fillStyle = theme.ink;
    ctx.font = `400 ${headline.size}px "${LETTERINGS[letteringOf(d.lettering)].family}", Impact, sans-serif`;
    headline.lines.forEach((words, i) => {
      const a = easeOutCubic(win(t, 0.1 + i * 0.08, 0.45));
      if (a <= 0) return;
      ctx.globalAlpha = a;
      ctx.fillText(words, wide ? SIDE : w / 2, plan.titleY + headline.first + i * headline.step + (1 - a) * 30);
    });
    ctx.globalAlpha = 1;

    if (art && plan.box) {
      const still = frameOf(art.picture, fc.clock);
      const { crop } = art;
      const [sw, sh] = [crop.w * still.width, crop.h * still.height];
      const k = Math.min(plan.box.w / sw, plan.box.h / sh);
      const [dw, dh] = [sw * k, sh * k];
      const into = { x: plan.box.x + (plan.box.w - dw) / 2, y: plan.box.y + plan.box.h - dh, w: dw, h: dh };
      const pop = win(t, 0.35, 0.6);
      if (pop > 0) {
        ctx.globalAlpha = Math.min(1, pop * 2.5);
        ctx.drawImage(still, crop.x * still.width, crop.y * still.height, sw, sh, into.x, into.y + (1 - easeOutBack(pop)) * 120, into.w, into.h);
        ctx.globalAlpha = 1;
      }
      fc.onZoom?.(into, d.image);
    }

    const { bottom, band } = plan;
    if (d.bottomLine.trim()) {
      const a = easeOutCubic(win(t, 0.6, 0.5));
      ctx.globalAlpha = a;
      ctx.fillStyle = colors.ink;
      ctx.textAlign = wide ? 'left' : 'center';
      ctx.textBaseline = 'middle';
      ctx.font = fc.type.body(700, bottom.size);
      const step = bottom.size * 1.25;
      bottom.lines.forEach((words, i) => ctx.fillText(words, wide ? SIDE : w / 2, band.y + band.h / 2 + (i - (bottom.lines.length - 1) / 2) * step + (1 - a) * 20));
      ctx.globalAlpha = 1;
      ctx.textBaseline = 'alphabetic';
    }

    if (fc.bare) return;
    // the tag where other cards say the name, and the number opposite
    const tag = d.tag.trim();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let after = SIDE;
    if (tag) {
      ctx.font = fc.type.body(700, 40);
      const words = ellipsize(ctx, tag.toUpperCase(), w * 0.4);
      const width = ctx.measureText(words).width + 64;
      ctx.beginPath();
      ctx.roundRect(SIDE - 4, 60, width, 76, 38);
      ctx.fillStyle = TAG_FILL;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = TAG_INK;
      ctx.stroke();
      ctx.fillStyle = TAG_INK;
      ctx.fillText(words, SIDE + 28, 100);
      after = SIDE + width + 24;
    }
    ctx.fillStyle = theme.ink;
    ctx.textAlign = 'right';
    ctx.font = fc.type.body(700, NUMBER_SIZE);
    const number = `${fc.index + 1}/${fc.total}`;
    ctx.fillText(number, w - SIDE, 100);
    if (fc.named) {
      const limit = w - SIDE - ctx.measureText(number).width - 24;
      ctx.textAlign = 'left';
      ctx.font = fc.type.body(600, BRAND_SIZE);
      ctx.fillText(ellipsize(ctx, fc.brand, limit - after), after, 100);
    }
    ctx.textBaseline = 'alphabetic';
  },
};

/** For the counters: whether the headline or the bottom line loses its end. */
export function posterCuts(fc: FaceContext, d: PosterData): { title: boolean; bottomLine: boolean } {
  const plan = layPoster(fc, d);
  return { title: plan.headline.cut, bottomLine: plan.bottom.cut };
}
