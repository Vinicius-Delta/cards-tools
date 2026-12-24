import { drawPlaceholder } from './blocks/image';
import { drawChrome, drawCover, drawLines, easeOutCubic, fitText, win } from './kit';
import { drawFramed, framingOf } from './framing';
import type { CardType, FaceContext } from './types';
import { frameOf, loadPicture, type Picture } from './picture';
import { loadVideo, Video } from './video';
import { isVideoName, trimRequest } from '../project/media';

export interface FullImageData {
  videoIn: number;
  videoOut: number;
  videoFor: string;
  kicker: string;
  line: string;
  image: string;
  /** How a picture is framed (framing.ts); videos use `videoFit`. */
  imageFrame?: unknown;
  /** How a video fills the screen: 'auto', 'fill' or 'fit'. */
  videoFit: string;
  title: string;
  body: string;
}


/** White text reads on any picture: it sits on a dark fade, with a soft shadow of its own. */
const INK = '#ffffff';

/** A dark band over part of `box`; `stops` are [share of the height, darkness] from top to bottom. */
function fade(ctx: CanvasRenderingContext2D, box: Box, stops: [number, number][]): void {
  const [from, to] = [stops[0][0], stops[stops.length - 1][0]];
  const g = ctx.createLinearGradient(0, box.y + from * box.h, 0, box.y + to * box.h);
  for (const [y, a] of stops) g.addColorStop((y - from) / (to - from), `rgba(10,10,16,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(box.x, box.y + from * box.h, box.w, (to - from) * box.h);
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Keeps the words on the picture readable. `faceH`: the card's height in its own pixels. */
function shade(ctx: CanvasRenderingContext2D, box: Box, faceH: number): void {
  fade(ctx, box, [[0, 0.75], [140 / faceH, 0.5], [300 / faceH, 0]]);
  fade(ctx, box, [[0.36, 0], [0.66, 0.55], [1, 0.88]]);
}

/** The brand, the number, the headline and the text, rising in as `t` goes. */
function words(fc: FaceContext, d: FullImageData, t: number): void {
  const { ctx, w, h, theme } = fc;
  const tall = h > w;
  const k = fc.type.k;
  const pad = PAD_WORDS;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  drawChrome({ ...fc, theme: { ...theme, ink: INK, muted: INK } }, 1, false);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  // words are placed from the bottom up: the text, then the headline above it
  let bottom = h - (tall ? 120 : 96);
  if (d.body) {
    const lineH = 64 * k;
    const body = fitBody(fc, d.body);
    const first = bottom - (body.lines.length - 1) * lineH;
    const a = easeOutCubic(win(t, 0.45, 0.5));
    ctx.globalAlpha = 0.9;
    drawLines(ctx, body.lines, pad, first, lineH, () => a * 0.9, () => (1 - a) * 24);
    ctx.globalAlpha = 1;
    bottom = first - 92 * k;
  }
  if (d.title) {
    const title = fitTitle(fc, d.title);
    const lineH = Math.round(title.size * 1.08);
    const a = easeOutCubic(win(t, 0.25, 0.5));
    drawLines(ctx, title.lines, pad, bottom - (title.lines.length - 1) * lineH, lineH, () => a, () => (1 - a) * 36);
  }
  ctx.restore();
}

/** How far the words stay from the card's sides. */
const PAD_WORDS = 90;

/** The headline as this card sets it. */
export function fitTitle(fc: FaceContext, text: string): ReturnType<typeof fitText> {
  const tall = fc.h > fc.w;
  const k = fc.type.k;
  return fitText(fc.ctx, text, { maxW: fc.w - PAD_WORDS * 2, maxLines: tall ? 3 : 2, size: (tall ? 112 : 100) * k, minSize: 68 * k, font: (s) => fc.type.title(700, s) });
}

/** The text under it. */
export function fitBody(fc: FaceContext, text: string): ReturnType<typeof fitText> {
  const k = fc.type.k;
  return fitText(fc.ctx, text, { maxW: fc.w - PAD_WORDS * 2, maxLines: fc.h > fc.w ? 4 : 3, size: 46 * k, minSize: 46 * k, font: (s) => fc.type.body(500, s) });
}

/** One picture or video over the whole card, with the words on top of it. A fixed layout, without blocks. */
export const fullImage: CardType<FullImageData> = {
  id: 'full-image',
  label: 'Full image',
  fields: [
    { key: 'image', label: 'Image or video', kind: 'image', video: true, hint: (d) => (isVideoName(d.image) ? 'A video grows to full screen and plays once, with sound.' : '') },
    // the part of the video that plays; `videoFor` is the file the times were set on
    { key: 'videoIn', label: 'Trim', kind: 'number', min: 0, trim: true, showIf: (d) => isVideoName(d.image) },
    { key: 'videoOut', label: 'Out', kind: 'number', min: 0, showIf: () => false },
    { key: 'videoFor', label: 'Trimmed file', kind: 'text', showIf: () => false },
    {
      key: 'videoFit',
      label: 'Full screen',
      kind: 'select',
      options: ['auto', 'fill', 'fit'],
      optionLabels: ['Auto', 'Fill', 'Fit'],
      segmented: true,
      hint: 'Auto fills the screen when the video and the format are both wide or both tall.',
      showIf: (d) => isVideoName(d.image),
    },
    { key: 'title', label: 'Headline', kind: 'text' },
    { key: 'body', label: 'Text', kind: 'multiline' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { kicker: '', line: '', image: '', videoIn: 0, videoOut: 0, videoFor: '', videoFit: 'auto', title: 'Headline', body: 'One line about this picture.' },
  duration: () => 1.8,
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  async prepare(d): Promise<Picture | Video | null> {
    // a missing or broken file falls back to the sample, not to a failed render
    if (!d.image) return null;
    const { from, to } = trimRequest(d);
    return (isVideoName(d.image) ? loadVideo(d.image, from, to) : loadPicture(d.image)).catch(() => null);
  },
  draw(fc, d, prep, t) {
    const { ctx, w, h } = fc;
    const picture = prep instanceof Video ? prep.poster : prep ? frameOf(prep as Picture, fc.clock) : null;

    // the picture is there as the card arrives, and settles into place
    const zoom = 1.06 - 0.06 * easeOutCubic(win(t, 0, 1.8));
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-w / 2, -h / 2);
    const box = { x: 0, y: 0, w, h };
    fc.onPicture?.(box);
    if (prep instanceof Video) drawCover(ctx, prep.poster, 0, 0, w, h, 0.5);
    else if (picture) drawFramed(ctx, picture, box, framingOf(d.imageFrame));
    else drawPlaceholder(ctx, 0, 0, w, h, '#ffffff', '#3d3e4a');
    ctx.restore();

    shade(ctx, { x: 0, y: 0, w, h }, h);
    words(fc, d, t);
  },
  veil: {
    shade: (ctx, box) => shade(ctx, box, box.w > box.h ? 1200 : 1600),
    words: (fc, d) => words(fc, d, 10),
  },
};
