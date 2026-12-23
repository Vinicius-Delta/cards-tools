/**
 * Pictures on a card. A still one is a plain image; an animated GIF is decoded up front into its
 * frames, so that the frame shown depends only on the card's clock and export matches the preview.
 */
import { loadImage } from './kit';

export type Still = CanvasImageSource & { width: number; height: number };

/** A decoded animation. `indexAt` and `frameAt` loop over its length. */
export class Animation {
  /** When each frame stops showing, in seconds from the start of a loop. */
  private readonly ends: number[] = [];
  constructor(
    private readonly frames: Still[],
    delays: number[],
  ) {
    let at = 0;
    for (const d of delays) this.ends.push((at += d));
  }

  /** Seconds one loop takes. */
  get length(): number {
    return this.ends[this.ends.length - 1];
  }

  indexAt(t: number): number {
    const at = Math.max(0, t) % this.length;
    let lo = 0;
    let hi = this.ends.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.ends[mid] > at + 1e-6) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  frameAt(t: number): Still {
    return this.frames[this.indexAt(t)];
  }
}

export type Picture = Still | Animation;

/** What a picture looks like `clock` seconds after its card's content started. */
export const frameOf = (p: Picture, clock = 0): Still => (p instanceof Animation ? p.frameAt(clock) : p);

/** Frames are shrunk to fit this side, and all of them together to this many pixels (4 bytes each). */
const MAX_SIDE = 1200;
const MAX_PIXELS = 60_000_000;
const MAX_FRAMES = 600;

async function decodeGif(data: ArrayBuffer): Promise<Animation | null> {
  const decoder = new ImageDecoder({ data, type: 'image/gif' });
  try {
    await decoder.completed;
    await decoder.tracks.ready;
    const count = Math.min(MAX_FRAMES, decoder.tracks.selectedTrack?.frameCount ?? 1);
    if (count < 2) return null;
    const frames: ImageBitmap[] = [];
    const delays: number[] = [];
    let size: { resizeWidth: number; resizeHeight: number; resizeQuality: 'high' } | undefined;
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      const w = image.displayWidth;
      const h = image.displayHeight;
      const s = Math.min(1, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_PIXELS / (count * w * h)));
      size ??= { resizeWidth: Math.max(1, Math.round(w * s)), resizeHeight: Math.max(1, Math.round(h * s)), resizeQuality: 'high' };
      frames.push(await createImageBitmap(image, size));
      // like browsers, a delay too short to be meant is read as a tenth of a second
      const seconds = (image.duration ?? 0) / 1e6;
      delays.push(seconds < 0.02 ? 0.1 : seconds);
      image.close();
    }
    return new Animation(frames, delays);
  } finally {
    decoder.close();
  }
}

async function read(url: string): Promise<Picture> {
  if (typeof ImageDecoder !== 'undefined') {
    try {
      const blob = await (await fetch(url)).blob();
      if (blob.type === 'image/gif') {
        const animation = await decodeGif(await blob.arrayBuffer());
        if (animation) return animation;
      }
    } catch {
      // not readable that way: the still picture below still works
    }
  }
  return loadImage(url);
}

/** Decoding is slow and a deck is rebuilt on every edit, so the last pictures used are kept. */
const cache = new Map<string, Promise<Picture>>();
const KEEP = 12;

export function loadPicture(url: string): Promise<Picture> {
  const hit = cache.get(url);
  const picture = hit ?? read(url);
  cache.delete(url);
  cache.set(url, picture);
  if (!hit) picture.catch(() => cache.delete(url));
  // dropped entries are left to the garbage collector: a deck on screen may still be drawing them
  while (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return picture;
}

/** The animations among a card's loaded assets. */
export function animationsIn(prepared: unknown): Animation[] {
  if (prepared instanceof Animation) return [prepared];
  if (Array.isArray(prepared)) return prepared.flatMap(animationsIn);
  if (prepared && Object.getPrototypeOf(prepared) === Object.prototype) return Object.values(prepared).flatMap(animationsIn);
  return [];
}
