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
  /** The picture as it is: no shade, words or card number over it. */
  clean?: boolean;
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
  const { title, body, top } = fitWords(fc, d.title, d.body);
  ctx.save();
  // words that climbed above the card's own shade bring some with them, on the picture and on a video
  if ((title || body) && top < h * SHADED_FROM) {
    fade(ctx, { x: 0, y: 0, w, h }, [[top / h - 0.14, 0], [top / h + 0.02, 0.42], [SHADED_FROM + 0.1, 0.2], [1, 0]]);
  }
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  drawChrome({ ...fc, theme: { ...theme, ink: INK, muted: INK } }, 1, false);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  // words are placed from the bottom up: the text, then the headline above it
  let bottom = h - (tall ? 120 : 96);
  if (body) {
    ctx.font = fc.type.body(500, body.size);
    const lineH = 64 * k;
    const first = bottom - (body.lines.length - 1) * lineH;
    const a = easeOutCubic(win(t, 0.45, 0.5));
    ctx.globalAlpha = 0.9;
    drawLines(ctx, body.lines, pad, first, lineH, () => a * 0.9, () => (1 - a) * 24);
    ctx.globalAlpha = 1;
    bottom = first - 92 * k;
  }
  if (title) {
    ctx.font = fc.type.title(700, title.size);
    const lineH = Math.round(title.size * 1.08);
    const a = easeOutCubic(win(t, 0.25, 0.5));
    drawLines(ctx, title.lines, pad, bottom - (title.lines.length - 1) * lineH, lineH, () => a, () => (1 - a) * 36);
  }
  ctx.restore();
}

/** How far the words stay from the card's sides. */
const PAD_WORDS = 90;

type Fit = ReturnType<typeof fitText>;

/** As high as long words may climb: the top of the card, above this share of its height, stays the picture's. */
const WORDS_FROM = 0.4;
/** Where the usual shade starts to darken, so that words above it get some of their own. */
const SHADED_FROM = 0.6;

function fitTitle(fc: FaceContext, text: string, maxLines: number): Fit {
  const k = fc.type.k;
  return fitText(fc.ctx, text, { maxW: fc.w - PAD_WORDS * 2, maxLines, size: (fc.h > fc.w ? 112 : 100) * k, minSize: 68 * k, font: (s) => fc.type.title(700, s) });
}

function fitBody(fc: FaceContext, text: string, maxLines: number): Fit {
  const k = fc.type.k;
  return fitText(fc.ctx, text, { maxW: fc.w - PAD_WORDS * 2, maxLines, size: 46 * k, minSize: 46 * k, font: (s) => fc.type.body(500, s) });
}

/**
 * The headline and the text as this card sets them, and the height their letters start at. They sit at
 * the bottom; ones too long for their usual lines take more, upwards, the headline first, as far as
 * WORDS_FROM. Only past that is anything cut.
 */
export function fitWords(fc: FaceContext, headline: string, text: string): { title: Fit | null; body: Fit | null; top: number } {
  const tall = fc.h > fc.w;
  const k = fc.type.k;
  const usual = { title: tall ? 3 : 2, body: tall ? 4 : 3 };
  let title = headline ? fitTitle(fc, headline, usual.title) : null;
  let body = text ? fitBody(fc, text, usual.body) : null;
  const topOf = (t: Fit | null, b: Fit | null): number => {
    let y = fc.h - (tall ? 120 : 96);
    if (b) y -= (b.lines.length - 1) * 64 * k + (t ? 92 * k : 46 * k * 0.8);
    if (t) y -= (t.lines.length - 1) * Math.round(t.size * 1.08) + t.size * 0.8;
    return y;
  };
  const limit = fc.h * WORDS_FROM;
  for (let n = usual.title + 1; title?.cut; n++) {
    const more = fitTitle(fc, headline, n);
    if (more.lines.length <= title.lines.length || topOf(more, body) < limit) break;
    title = more;
  }
  for (let n = usual.body + 1; body?.cut; n++) {
    const more = fitBody(fc, text, n);
    if (more.lines.length <= body.lines.length || topOf(title, more) < limit) break;
    body = more;
  }
  return { title, body, top: topOf(title, body) };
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
    { key: 'clean', label: 'Picture only', kind: 'check', hint: 'No shade, no words and no card number over the picture.' },
    { key: 'title', label: 'Headline', kind: 'text', showIf: (d) => d.clean !== true },
    { key: 'body', label: 'Text', kind: 'multiline', showIf: (d) => d.clean !== true },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { kicker: '', line: '', image: '', videoIn: 0, videoOut: 0, videoFor: '', videoFit: 'auto', title: 'Headline', body: 'One line about this picture.', clean: false },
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
    if (picture && !(prep instanceof Video)) fc.onZoom?.(box, d.image);
    ctx.restore();

    if (d.clean) return;
    shade(ctx, { x: 0, y: 0, w, h }, h);
    words(fc, d, t);
  },
  veil: {
    shade: (ctx, box, d) => (d?.clean ? undefined : shade(ctx, box, box.w > box.h ? 1200 : 1600)),
    words: (fc, d) => (d.clean ? undefined : words(fc, d, 10)),
  },
};
