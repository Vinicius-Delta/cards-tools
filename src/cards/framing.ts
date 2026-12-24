/**
 * How a card's picture sits in its area: cropped to fill it, zoomed and moved, or whole over a
 * blurred copy of itself. The file is never changed; only these numbers are saved with the card.
 */
import type { Still } from './picture';

export interface Framing {
  /** Whole picture over its own blur, instead of cropped to fill. */
  fit: boolean;
  /** 1..MAX_ZOOM, over the size that fills (or fits) the area. */
  zoom: number;
  /** Which part shows, 0..1 along each side; 0.5 is centered. */
  x: number;
  y: number;
}

/** What is saved in the card's data, with the file it was made on. */
export interface SavedFraming extends Framing {
  of: string;
}

export const MAX_ZOOM = 4;
export const UNFRAMED: Framing = { fit: false, zoom: 1, x: 0.5, y: 0.5 };

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const within = (v: unknown, lo: number, hi: number, usual: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : usual);

/** Saved data as a framing; anything missing or unusable is the usual one. */
export function framingOf(raw: unknown): Framing {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Partial<Framing>;
  return { fit: f.fit === true, zoom: within(f.zoom, 1, MAX_ZOOM, 1), x: within(f.x, 0, 1, 0.5), y: within(f.y, 0, 1, 0.5) };
}

/** The two screens of a before and after; each is framed on its own, in `compare<Side>Frame`. */
export type Side = 'Before' | 'After';

/**
 * The framing saved for the picture now on a side, if any. It goes with its picture, so swapping the
 * two keeps each framing; `compareFrame` is the single one older projects saved for both.
 */
export function sideFraming(data: Record<string, unknown>, side: Side): SavedFraming | undefined {
  const picture = data[`compare${side}`];
  if (!picture) return undefined;
  const made = (key: string): SavedFraming | undefined => data[key] as SavedFraming | undefined;
  const own = [side, side === 'Before' ? 'After' : 'Before'].map((s) => made(`compare${s}Frame`)).find((f) => f?.of === picture);
  if (own) return own;
  const both = made('compareFrame');
  return both && (both.of === data.compareBefore || both.of === data.compareAfter) ? both : undefined;
}

export const isUnframed = (f: Framing): boolean => !f.fit && Math.abs(f.zoom - 1) < 0.001 && Math.abs(f.x - 0.5) < 0.001 && Math.abs(f.y - 0.5) < 0.001;

/** Where the whole picture lands, so that the framed part of it covers or sits inside `box`. */
export function framedRect(iw: number, ih: number, box: Box, f: Framing): Box {
  const s = (f.fit ? Math.min(box.w / iw, box.h / ih) : Math.max(box.w / iw, box.h / ih)) * f.zoom;
  const w = iw * s;
  const h = ih * s;
  return { x: box.x + (box.w - w) * f.x, y: box.y + (box.h - h) * f.y, w, h };
}

/** A small, soft copy of a picture that covers a `w` by `h` area; kept, as a card is drawn every frame. */
const soft = new WeakMap<object, Map<string, HTMLCanvasElement>>();

export function blurred(img: Still, w: number, h: number): HTMLCanvasElement {
  let sizes = soft.get(img);
  if (!sizes) soft.set(img, (sizes = new Map()));
  const sw = Math.max(1, Math.round(w / 8));
  const sh = Math.max(1, Math.round(h / 8));
  const key = `${sw}x${sh}`;
  let out = sizes.get(key);
  if (!out) {
    out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    const g = out.getContext('2d')!;
    g.filter = 'blur(4px) brightness(0.62)';
    // drawn past the edges, so the blur has no soft border
    const pad = 10;
    const s = Math.max((sw + pad * 2) / img.width, (sh + pad * 2) / img.height);
    g.drawImage(img, (sw - img.width * s) / 2, (sh - img.height * s) / 2, img.width * s, img.height * s);
    sizes.set(key, out);
  }
  return out;
}

/** Draw a picture into `box` as framed. The caller's clip stays in force. */
export function drawFramed(ctx: CanvasRenderingContext2D, img: Still, box: Box, f: Framing): void {
  if (!img.width || !img.height) return;
  const r = framedRect(img.width, img.height, box, f);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  if (f.fit) {
    ctx.drawImage(blurred(img, box.w, box.h), box.x, box.y, box.w, box.h);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 14;
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
    ctx.restore();
  } else {
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
  }
  ctx.restore();
}
