import { clamp01, easeOutCubic, roundRect, win } from '../kit';
import { drawFramed, framingOf } from '../framing';
import type { LargeBlock } from './types';
import { frameOf, loadPicture, type Picture } from '../picture';


export const IMAGE_CORNER = 36;
/** Between two pictures that share the area. */
const GAP = 24;

/** Whether a picture is taller than wide, by its name; learned when it is loaded. */
const tallness = new Map<string, boolean>();

/** What the two pictures of a card are known by: their files, which `cardSpec` notes beside their addresses. */
const namesOf = (d: { image?: unknown; image2?: unknown; pictureNames?: unknown }): unknown[] => (Array.isArray(d.pictureNames) ? d.pictureNames : [d.image, d.image2]);

/**
 * How a card with a second picture shows the two: side by side or one above the other, and whether
 * both are taller than wide. Null with one picture. `top` is where a wide card was told to put the
 * headline: over the pictures (true), at their left (false), or left to the card (null). Left to
 * itself (`imageLayout` "auto"), wide pictures stack on a portrait card and tall ones stand side by
 * side; a wide card has them side by side, except wide ones in the column beside other text (`area`),
 * which would cut most of each.
 */
export function arrangement(d: { image?: unknown; image2?: unknown; imageLayout?: unknown; pictureNames?: unknown }, landscape: boolean, area?: { w: number; h: number }): { side: boolean; tall: boolean; top: boolean | null } | null {
  if (!d.image2) return null;
  const known = namesOf(d)
    .filter((n): n is string => typeof n === 'string' && !!n)
    .map((n) => tallness.get(n));
  const tall = known.length > 0 && known.every(Boolean);
  const room = landscape && (!area || area.w > area.h * 1.6);
  const layout = d.imageLayout;
  const chosen = layout === 'side' || layout === 'side-top' || layout === 'side-left';
  // "side by side" chosen on a portrait card says nothing of the headline: on a wide one it goes by the pictures
  const top = layout === 'side-top' ? true : layout === 'side-left' ? false : layout === 'side' ? !tall : null;
  return { side: chosen || (layout !== 'stacked' && (room || tall)), tall, top };
}

/** One picture, cropped to fill its area unless framed otherwise; a second one shares that area. */
export const image: LargeBlock = {
  kind: 'image',
  label: 'Image',
  large: true,
  fields: [
    // its editor handles the two below as well
    { key: 'image', label: 'Image', kind: 'image', pair: true },
    { key: 'image2', label: 'Second image', kind: 'image', showIf: () => false },
    { key: 'imageLayout', label: 'Layout', kind: 'select', options: ['auto', 'stacked', 'side', 'side-top', 'side-left'], optionLabels: ['Auto', 'Stacked', 'Side by side', 'Side by side, headline on top', 'Side by side, headline at the left'], hint: 'How two pictures share the card: "auto" follows their shapes. The last two also place the headline of a wide card.', showIf: () => false },
  ],
  defaults: { image: '' },
  duration: () => 1.6,
  async prepare(d): Promise<Picture | null | { pair: (Picture | null)[] }> {
    // a missing or broken file falls back to the sample, not to a failed render
    const load = (src: unknown): Promise<Picture | null> => (typeof src === 'string' && src ? loadPicture(src).catch(() => null) : Promise.resolve(null));
    if (!d.image2) return load(d.image);
    const pair = await Promise.all([load(d.image), load(d.image2)]);
    const names = namesOf(d);
    pair.forEach((p, i) => {
      if (!p || typeof names[i] !== 'string') return;
      const still = frameOf(p);
      tallness.set(names[i] as string, still.height > still.width);
    });
    return { pair };
  },
  // without a headline the picture takes its room too; two of them start higher than one, and on a
  // wide card with the headline above them (`below`) they start under it
  top: (d, landscape, below) => (landscape ? (below && d.title !== '' ? 340 : 170) : d.title === '' ? 170 : d.image2 ? 440 : 620),
  draw(fc, d, prep, t, box) {
    const { ctx, theme } = fc;
    const two = arrangement(d, fc.w > fc.h, box);
    const pictures = two ? ((prep as { pair?: (Picture | null)[] } | null)?.pair ?? []) : [prep as Picture | null];
    const w = two?.side ? (box.w - GAP) / 2 : box.w;
    const h = two && !two.side ? (box.h - GAP) / 2 : box.h;
    for (let i = 0; i < (two ? 2 : 1); i++) {
      const at = { x: box.x + (two?.side ? i * (w + GAP) : 0), y: box.y + (two && !two.side ? i * (h + GAP) : 0), w, h };
      // the second comes in a moment after the first
      const a = easeOutCubic(win(t, 0.15 + i * 0.15, 0.8));
      ctx.save();
      ctx.globalAlpha = clamp01(a * 2);
      ctx.translate(0, (1 - a) * 60);
      roundRect(ctx, at.x, at.y, at.w, at.h, IMAGE_CORNER);
      ctx.clip();
      // the image editor asks where one of them is
      if (i === (two ? Number(d.imageShow ?? 0) : 0)) fc.onPicture?.(two ? at : box);
      const picture = pictures[i];
      if (picture) {
        drawFramed(ctx, frameOf(picture, fc.clock), at, framingOf(d[i ? 'image2Frame' : 'imageFrame']));
        fc.onZoom?.(at, d[i ? 'image2' : 'image']);
      }
      else drawPlaceholder(ctx, at.x, at.y, at.w, at.h, theme.ink, theme.top);
      ctx.restore();
    }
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
