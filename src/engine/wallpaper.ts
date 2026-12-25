/**
 * A picture behind the whole video in place of its background color: framed to the video, shaded
 * where the words are so that they read, and blurred once the cards come in, if asked to.
 */
import { drawFramed, type Framing } from '../cards/framing';
import type { Still } from '../cards/picture';
import type { ShellColors } from './types';

/** The page's words on a light picture, and on a dark one. */
export const ON_LIGHT: ShellColors = { strong: '#1f1e1c', text: '#1f1e1c', muted: '#46423e' };
export const ON_DARK: ShellColors = { strong: '#ffffff', text: '#ffffff', muted: '#e8e5ee' };

/** How far a full blur reaches, in pixels of a frame 1080 across its short side. */
const MAX_BLUR = 64;

const canvasOf = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/** The picture alone, framed to a video of `w` by `h`. */
export function drawWallpaper(ctx: CanvasRenderingContext2D, still: Still, frame: Framing, w: number, h: number): void {
  ctx.imageSmoothingQuality = 'high';
  drawFramed(ctx, still, { x: 0, y: 0, w, h }, frame);
}

/** Whether dark words read better than white ones where the words of the video go. */
export function isLight(picture: HTMLCanvasElement): boolean {
  const wide = picture.width > picture.height;
  const c = canvasOf(48, (48 * picture.height) / picture.width);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(picture, 0, 0, c.width, c.height);
  const mean = (x: number, y: number, w: number, h: number): number => {
    const { data } = g.getImageData(x, y, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    return sum / (data.length / 4);
  };
  const top = mean(0, 0, c.width, c.height * 0.14);
  // a wide video has its words in a column on the left, a tall one under the cards
  const rest = wide ? mean(0, 0, c.width * 0.36, c.height) : mean(0, c.height * 0.78, c.width, c.height * 0.22);
  return (top + rest) / 2 > 140;
}

/** The soft shade under the words: white under dark words, near black under white ones. */
export function drawShade(ctx: CanvasRenderingContext2D, w: number, h: number, light: boolean): void {
  const rgb = light ? '255,255,255' : '6,5,12';
  const strength = light ? 0.7 : 0.66;
  const fade = (x0: number, y0: number, x1: number, y1: number): CanvasGradient => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(${rgb},${(strength * (1 - i / 8) ** 1.1).toFixed(3)})`);
    return g;
  };
  const wide = w > h;
  ctx.save();
  ctx.fillStyle = fade(0, 0, 0, h * 0.17);
  ctx.fillRect(0, 0, w, h * 0.17);
  const foot = wide ? 0.2 : 0.26;
  ctx.fillStyle = fade(0, h, 0, h * (1 - foot));
  ctx.fillRect(0, h * (1 - foot), w, h * foot);
  if (wide) {
    ctx.fillStyle = fade(0, 0, w * 0.42, 0);
    ctx.fillRect(0, 0, w * 0.42, h);
  }
  ctx.restore();
}

/** A blurred copy, a quarter of the size. Its edges are stretched outwards, so none turns see-through. */
function softCopy(sharp: HTMLCanvasElement, radius: number): HTMLCanvasElement {
  const out = canvasOf(sharp.width / 4, sharp.height / 4);
  const r = radius / 4;
  const pad = Math.ceil(r * 3);
  const wider = canvasOf(out.width + pad * 2, out.height + pad * 2);
  const g = wider.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(sharp, 0, 0, wider.width, wider.height);
  g.drawImage(sharp, pad, pad, out.width, out.height);
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  ctx.filter = `blur(${r}px)`;
  ctx.drawImage(wider, -pad, -pad);
  return out;
}

/** The wallpaper of one video, drawn on `canvas` as far into its blur as it is told. */
export class Backdrop {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private sharp = canvasOf(1, 1);
  private soft: HTMLCanvasElement | null = null;
  private shade = canvasOf(1, 1);
  /** Whether the words go dark on it. */
  light = false;

  constructor(
    private readonly still: Still,
    private readonly frame: Framing,
    /** 0 for none, up to 1. */
    readonly blur: number,
  ) {}

  resize(w: number, h: number): void {
    this.canvas.width = w;
    this.canvas.height = h;
    this.sharp = canvasOf(w, h);
    drawWallpaper(this.sharp.getContext('2d')!, this.still, this.frame, w, h);
    this.light = isLight(this.sharp);
    this.soft = this.blur > 0 ? softCopy(this.sharp, (this.blur * MAX_BLUR * Math.min(w, h)) / 1080) : null;
    this.shade = canvasOf(w, h);
    drawShade(this.shade.getContext('2d')!, w, h, this.light);
  }

  /** `k`: 0 the picture sharp, 1 blurred. */
  paint(k: number): void {
    const { ctx, canvas } = this;
    ctx.globalAlpha = 1;
    ctx.drawImage(this.sharp, 0, 0);
    if (this.soft && k > 0) {
      ctx.globalAlpha = k;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.soft, 0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(this.shade, 0, 0);
  }
}
