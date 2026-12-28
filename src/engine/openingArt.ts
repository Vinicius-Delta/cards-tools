/**
 * What an opening shows behind the words in place of the stack: a picture or video of its own, a
 * before and after, or four cards of the deck. It is painted over the background, under the cards
 * coming in, and gives way to the background as the first of them arrives.
 */
import * as THREE from 'three';
import { drawFramed, framingOf, UNFRAMED, type Box, type Framing } from '../cards/framing';
import { Animation, frameOf, type Picture, type Still } from '../cards/picture';
import { Video } from '../cards/video';
import { clamp01, easeInOutCubic, easeOutCubic } from './ease';
import { COMPARE_REST, COMPARE_SWEEP } from './opening';
import type { ShellColors } from './types';

export interface Art {
  /** What shows `t` seconds into the opening: equal strings mean equal pictures. */
  key(t: number): string;
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void;
  /** The video in it, which has to be kept in step. */
  video?: Video | null;
}

/**
 * "Full picture": it fills the frame, shaded so that white words read on it. A video plays without
 * sound and starts over if it is shorter than the opening. `still`: a video shows its first frame,
 * for pictures of the opening that must not move it.
 */
export function pictureArt(source: Picture | Video, still = false): Art {
  if (source instanceof Video) {
    // heard wherever it plays; a still one is never played
    source.element.muted = still;
    source.element.loop = true;
  }
  const video = source instanceof Video && !still ? source : null;
  const frame = (t: number): { picture: CanvasImageSource; width: number; height: number } => {
    if (source instanceof Video) {
      const { element, poster } = source;
      return video ? { picture: element, width: element.videoWidth, height: element.videoHeight } : { picture: poster, width: poster.width, height: poster.height };
    }
    const picture = frameOf(source, t);
    return { picture, width: picture.width, height: picture.height };
  };
  return {
    video,
    key: (t) => (video ? video.element.currentTime.toFixed(3) : source instanceof Animation ? String(source.indexAt(t)) : ''),
    draw(ctx, W, H, t) {
      const { picture, width, height } = frame(t);
      const k = Math.max(W / width, H / height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(picture, (W - width * k) / 2, (H - height * k) / 2, width * k, height * k);
      const fade = (from: number, to: number, strength: number): void => {
        const g = ctx.createLinearGradient(0, from, 0, to);
        for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(6,5,12,${(strength * (1 - i / 8) ** 1.1).toFixed(3)})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, Math.min(from, to), W, Math.abs(to - from));
      };
      fade(0, H * 0.22, 0.62);
      fade(H, H * 0.36, 0.86);
    },
  };
}

export interface Compared {
  picture: Picture;
  frame?: Framing;
}

/** Where a "Before / after" opening has room for its picture, as parts of the frame. */
export const compareBox = (W: number, H: number): Box => {
  const u = Math.min(W, H) / 1080;
  return W > H ? { x: W - 1100 * u, y: 98 * u, w: 1004 * u, h: 790 * u } : { x: 72 * u, y: 0.1125 * H, w: W - 144 * u, h: 0.6 * H };
};

/**
 * The panel inside that room: the shape of the pictures, so that each shows whole. Two of different
 * shapes get a panel that holds both, each over its own blur where it is narrower or shorter.
 */
export function comparePanel(room: Box, pictures: { width: number; height: number }[]): Box {
  const fitted = pictures
    .filter((p) => p.width && p.height)
    .map((p) => {
      const k = Math.min(room.w / p.width, room.h / p.height);
      return { w: p.width * k, h: p.height * k };
    });
  if (!fitted.length) return room;
  const w = Math.max(...fitted.map((f) => f.w));
  const h = Math.max(...fitted.map((f) => f.h));
  return { x: room.x + (room.w - w) / 2, y: room.y + (room.h - h) / 2, w, h };
}

/** A picture in that panel: whole, unless it was zoomed into on its card. */
function inPanel(picture: Still, panel: Box, frame: Framing | undefined): Framing {
  const made = framingOf(frame);
  if (made.zoom > 1.001) return made;
  // the same shape fills the panel as it is, with no blur behind to draw
  const same = Math.abs(picture.width / picture.height / (panel.w / panel.h) - 1) < 0.01;
  return { ...UNFRAMED, fit: !same };
}

/** `side`: 0 or 1 holds it on Before or After, for the two pictures a post makes of it. */
export function compareArt(before: Compared, after: Compared, colors: () => ShellColors, font: string, side: () => number | null = () => null): Art {
  const swept = (t: number): number => side() ?? easeInOutCubic(clamp01((t - COMPARE_REST) / COMPARE_SWEEP));
  const moving = (p: Picture, t: number): number => (p instanceof Animation ? p.indexAt(t) : 0);
  return {
    key: (t) => `${swept(t)} ${moving(before.picture, t)} ${moving(after.picture, t)}`,
    draw(ctx, W, H, t) {
      const u = Math.min(W, H) / 1080;
      const box = comparePanel(compareBox(W, H), [frameOf(before.picture, t), frameOf(after.picture, t)]);
      const p = swept(t);
      const radius = 38 * u;
      const panel = (): void => {
        ctx.beginPath();
        ctx.roundRect(box.x, box.y, box.w, box.h, radius);
      };
      const picture = (side: Compared): void => {
        const still = frameOf(side.picture, t);
        drawFramed(ctx, still, box, inPanel(still, box, side.frame));
      };
      ctx.save();
      ctx.shadowColor = 'rgba(30,20,12,0.24)';
      ctx.shadowBlur = 60 * u;
      ctx.shadowOffsetY = 22 * u;
      panel();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
      // the after comes in from the right
      const split = box.x + box.w * (1 - p);
      ctx.save();
      panel();
      ctx.clip();
      picture(before);
      if (p > 0) {
        ctx.beginPath();
        ctx.rect(split, box.y, box.x + box.w - split, box.h);
        ctx.clip();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        picture(after);
      }
      ctx.restore();
      if (p > 0 && p < 1) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(split - 3 * u, box.y, 6 * u, box.h);
        const mid = box.y + box.h / 2;
        ctx.beginPath();
        ctx.arc(split, mid, 34 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1f1e1c';
        ctx.lineWidth = 4 * u;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const way of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(split + way * 8 * u, mid - 9 * u);
          ctx.lineTo(split + way * 17 * u, mid);
          ctx.lineTo(split + way * 8 * u, mid + 9 * u);
          ctx.stroke();
        }
      }
      // which of the two is on screen: a switch under the picture, its knob sliding with the sweep
      const [pw, ph] = [428 * u, 76 * u];
      const px = box.x + (box.w - pw) / 2;
      const py = box.y + box.h + 36 * u;
      const { strong, muted } = colors();
      const pill = (x: number, width: number): void => {
        ctx.beginPath();
        ctx.roundRect(x, py, width, ph, ph / 2);
        ctx.fill();
      };
      ctx.fillStyle = strong;
      ctx.globalAlpha = 0.08;
      pill(px, pw);
      ctx.globalAlpha = 1;
      const [knob, width] = [px + (pw / 2) * p + 4 * u * (1 - p), pw / 2 - 4 * u];
      pill(knob, width);
      ctx.font = `600 ${31 * u}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const words = (color: string): void => {
        ctx.fillStyle = color;
        ['Before', 'After'].forEach((word, i) => ctx.fillText(word, px + pw / 4 + (i * pw) / 2, py + ph / 2 + 2 * u));
      };
      words(muted);
      // where the knob is over a word, the word takes the knob's opposite
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(knob, py, width, ph, ph / 2);
      ctx.clip();
      words(lightness(strong) > 0.5 ? '#1f1e1c' : '#ffffff');
      ctx.restore();
    },
  };
}

const lightness = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/** "Mosaic": when the first card starts to rise, how far apart the next ones are, and how long each takes. */
const RISE_AT = 0.15;
const RISE_STEP = 0.18;
const RISE = 0.65;

/** Four cards in a block on a tall video, in a row on a wide one; `ratio` is a card's width over its height. */
export function mosaicBoxes(W: number, H: number, ratio: number): Box[] {
  const u = Math.min(W, H) / 1080;
  const [margin, gap] = [56 * u, 32 * u];
  if (W > H) {
    const w = (W - 2 * margin - 3 * gap) / 4;
    const h = w / ratio;
    return [0, 1, 2, 3].map((i) => ({ x: margin + i * (w + gap), y: 190 * u, w, h }));
  }
  // on a 4:5 page the block is held by its height, to leave the words their room
  const w = Math.min((W - 2 * margin - gap) / 2, H < 1.5 * W ? ((0.627 * H - gap) / 2) * ratio : Infinity);
  const h = w / ratio;
  const left = (W - 2 * w - gap) / 2;
  return [0, 1, 2, 3].map((i) => ({ x: left + (i % 2) * (w + gap), y: 0.103 * H + Math.floor(i / 2) * (h + gap), w, h }));
}

/** How much larger than its tile a see-through card with a solid part of its own stands in a "Mosaic". */
export const MOSAIC_GROW = 1.12;

/**
 * One of the four in a "Mosaic". `cut`: a card of a shape of its own, which stands on no tile: its
 * solid part, in the picture's pixels, casts the shadow, and it is drawn `grow` times its tile.
 */
export interface MosaicFace {
  image: Still;
  cut?: { x: number; y: number; w: number; h: number; r: number; grow: number };
}

/** `faces` are the four cards, each already drawn in full, upright in a wide video too. */
export function mosaicArt(faces: MosaicFace[], radius: number): Art {
  const risen = (i: number, t: number): number => clamp01((t - RISE_AT - i * RISE_STEP) / RISE);
  return {
    key: (t) => faces.map((_, i) => risen(i, t)).join(),
    draw(ctx, W, H, t) {
      const u = Math.min(W, H) / 1080;
      const boxes = mosaicBoxes(W, H, faces[0].image.width / faces[0].image.height);
      faces.forEach(({ image, cut }, i) => {
        const p = risen(i, t);
        if (p <= 0) return;
        const b = boxes[i];
        const y = b.y + (1 - easeOutCubic(p)) * 220 * u;
        const r = radius * b.w;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p * 2);
        ctx.shadowColor = 'rgba(30,20,12,0.2)';
        ctx.shadowBlur = 44 * u;
        ctx.shadowOffsetY = 16 * u;
        ctx.imageSmoothingQuality = 'high';
        if (cut) {
          const k = (b.w / image.width) * cut.grow;
          ctx.translate(b.x + b.w / 2, y + b.h / 2);
          ctx.scale(k, k);
          ctx.translate(-image.width / 2, -image.height / 2);
          const solid = (): void => ctx.roundRect(cut.x, cut.y, cut.w, cut.h, cut.r);
          ctx.save();
          // only the shadow: what casts it is kept out of the picture, so no rim of it shows
          ctx.beginPath();
          ctx.rect(-image.width, -image.height, 3 * image.width, 3 * image.height);
          solid();
          ctx.clip('evenodd');
          ctx.beginPath();
          solid();
          ctx.fill();
          ctx.restore();
          ctx.shadowColor = 'transparent';
          ctx.drawImage(image, 0, 0);
        } else {
          ctx.beginPath();
          ctx.roundRect(b.x, y, b.w, b.h, r);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.clip();
          ctx.drawImage(image, b.x, y, b.w, b.h);
        }
        ctx.restore();
      });
    },
  };
}

export class OpeningLayer {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  /** The art by itself, to be laid over the background as far in as asked. */
  private readonly front = document.createElement('canvas');
  private readonly frontCtx = this.front.getContext('2d', { willReadFrequently: true })!;
  private frontKey = '';
  private painted = '';
  texture = this.makeTexture();

  constructor(private readonly art: Art) {}

  get video(): Video | null {
    return this.art.video ?? null;
  }

  private makeTexture(): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(this.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }

  resize(w: number, h: number): void {
    this.canvas.width = this.front.width = w;
    this.canvas.height = this.front.height = h;
    this.texture.dispose();
    this.texture = this.makeTexture();
    this.painted = this.frontKey = '';
  }

  frameKey(t: number): string {
    return this.art.key(t);
  }

  /**
   * The art at `t` over `under` (a color, or the wallpaper as it looks now), as far in as `alpha`
   * says. `underKey` changes when what is under does.
   */
  paint(under: string | HTMLCanvasElement, underKey: string, alpha: number, t: number): void {
    const shows = this.art.key(t);
    const key = `${underKey} ${alpha} ${shows}`;
    if (key === this.painted) return;
    this.painted = key;
    const { ctx, front, frontCtx } = this;
    const { width: W, height: H } = this.canvas;
    if (shows !== this.frontKey || !shows) {
      frontCtx.reset();
      this.art.draw(frontCtx, W, H, t);
      this.frontKey = shows;
    }
    ctx.globalAlpha = 1;
    if (typeof under === 'string') {
      ctx.fillStyle = under;
      ctx.fillRect(0, 0, W, H);
    } else ctx.drawImage(under, 0, 0, W, H);
    ctx.globalAlpha = alpha;
    ctx.drawImage(front, 0, 0);
    ctx.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }

  /** Keeps a video in step with the opening, `t` seconds into it. */
  sync(t: number, playing: boolean): void {
    const v = this.video;
    if (v) v.sync(Math.max(0, t) % v.duration, playing);
  }

  /** A video runs by itself, round and round: for the web page, which has no timeline to keep to. */
  run(on: boolean): void {
    const v = this.video;
    if (!v) return;
    if (on) {
      v.element.currentTime = v.from;
      v.element.muted = false;
      // with sound if the browser allows it, which it does once the page has been clicked
      void v.element.play().catch(() => {
        v.element.muted = true;
        void v.element.play().catch(() => undefined);
      });
    } else v.element.pause();
  }

  /** Brings a video to exactly `t` and waits for that frame, for writing a file. */
  async seek(t: number): Promise<void> {
    const v = this.video;
    if (!v) return;
    const el = v.element;
    el.pause();
    const at = v.from + (Math.max(0, t) % v.duration);
    if (Math.abs(el.currentTime - at) < 1e-4 && !el.seeking) return;
    await new Promise<void>((resolve) => {
      el.addEventListener('seeked', () => resolve(), { once: true });
      el.currentTime = at;
    });
  }

  dispose(): void {
    this.video?.stop();
    this.texture.dispose();
  }
}
