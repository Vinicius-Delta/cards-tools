import { clamp01, easeOutCubic, roundRect, win } from '../kit';
import { drawFramed, framingOf } from '../framing';
import type { LargeBlock } from './types';
import { frameOf, loadPicture, type Picture } from '../picture';


export const IMAGE_CORNER = 36;

/** One picture, cropped to fill its area unless framed otherwise. */
export const image: LargeBlock = {
  kind: 'image',
  label: 'Image',
  large: true,
  fields: [{ key: 'image', label: 'Image', kind: 'image', hint: 'Without one, the card shows a sample picture.' }],
  defaults: { image: '' },
  duration: () => 1.6,
  async prepare(d): Promise<Picture | null> {
    // a missing or broken file falls back to the sample, not to a failed render
    return d.image ? loadPicture(d.image).catch(() => null) : null;
  },
  // without a headline the picture takes its room too
  top: (d, landscape) => (landscape || d.title === '' ? 170 : 620),
  draw(fc, d, prep, t, box) {
    const { ctx, theme } = fc;
    const { x, y, w, h } = box;
    const a = easeOutCubic(win(t, 0.15, 0.8));
    ctx.save();
    ctx.globalAlpha = clamp01(a * 2);
    ctx.translate(0, (1 - a) * 60);
    roundRect(ctx, x, y, w, h, IMAGE_CORNER);
    ctx.clip();
    fc.onPicture?.(box);
    if (prep) drawFramed(ctx, frameOf(prep as Picture, fc.clock), box, framingOf(d.imageFrame));
    else drawPlaceholder(ctx, x, y, w, h, theme.ink, theme.top);
    ctx.restore();
  },
};

/** A plain landscape in shades of the card, so it is clearly a stand-in. */
export function drawPlaceholder(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ink: string, paper: string): void {
  ctx.fillStyle = paper;
  ctx.fillRect(x, y, w, h);
  ctx.save();
  ctx.fillStyle = ink;
  ctx.globalAlpha *= 0.1;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.save();
  ctx.fillStyle = ink;
  ctx.globalAlpha *= 0.22;
  ctx.beginPath();
  ctx.arc(x + w * 0.72, y + h * 0.3, Math.min(w, h) * 0.12, 0, Math.PI * 2);
  ctx.fill();
  for (const [top, bend] of [[0.62, 0.3], [0.76, 0.68]]) {
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + h * (top + 0.1));
    ctx.quadraticCurveTo(x + w * bend, y + h * (top - 0.22), x + w, y + h * (top + 0.05));
    ctx.lineTo(x + w, y + h);
    ctx.fill();
  }
  ctx.restore();
}
