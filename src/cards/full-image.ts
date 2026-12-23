import { drawPlaceholder } from './blocks/image';
import { drawChrome, drawCover, drawLines, easeOutCubic, fitText, win } from './kit';
import type { CardType } from './types';
import { frameOf, loadPicture, type Picture } from './picture';

export interface FullImageData {
  kicker: string;
  line: string;
  image: string;
  title: string;
  body: string;
}


/** White text reads on any picture: it sits on a dark fade, with a soft shadow of its own. */
const INK = '#ffffff';

/** A dark band over the picture; `stops` are [height in pixels, darkness] from top to bottom. */
function fade(ctx: CanvasRenderingContext2D, w: number, stops: [number, number][]): void {
  const [from, to] = [stops[0][0], stops[stops.length - 1][0]];
  const g = ctx.createLinearGradient(0, from, 0, to);
  for (const [y, a] of stops) g.addColorStop((y - from) / (to - from), `rgba(10,10,16,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, from, w, to - from);
}

/** One picture over the whole card, with the words on top of it. A fixed layout, without blocks. */
export const fullImage: CardType<FullImageData> = {
  id: 'full-image',
  label: 'Full image',
  fields: [
    { key: 'image', label: 'Image', kind: 'image', hint: 'It fills the whole card. Without one, the card shows a sample picture.' },
    { key: 'title', label: 'Headline', kind: 'text' },
    { key: 'body', label: 'Text', kind: 'multiline' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { kicker: '', line: '', image: '', title: 'Headline', body: 'One line about this picture.' },
  duration: () => 1.8,
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  async prepare(d): Promise<Picture | null> {
    // a missing or broken file falls back to the sample, not to a failed render
    return d.image ? loadPicture(d.image).catch(() => null) : null;
  },
  draw(fc, d, prep, t) {
    const { ctx, w, h, theme } = fc;
    const tall = h > w;
    const k = fc.type.k;
    const pad = 90;

    // the picture is there as the card arrives, and settles into place
    const zoom = 1.06 - 0.06 * easeOutCubic(win(t, 0, 1.8));
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-w / 2, -h / 2);
    if (prep) drawCover(ctx, frameOf(prep as Picture, fc.clock), 0, 0, w, h, 0.5);
    else drawPlaceholder(ctx, 0, 0, w, h, '#ffffff', '#3d3e4a');
    ctx.restore();

    fade(ctx, w, [[0, 0.75], [140, 0.5], [300, 0]]);
    fade(ctx, w, [[h * 0.36, 0], [h * 0.66, 0.55], [h, 0.88]]);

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
      const body = fitText(ctx, d.body, { maxW: w - pad * 2, maxLines: tall ? 4 : 3, size: 46 * k, minSize: 46 * k, font: (s) => fc.type.body(500, s) });
      const first = bottom - (body.lines.length - 1) * lineH;
      const a = easeOutCubic(win(t, 0.45, 0.5));
      ctx.globalAlpha = 0.9;
      drawLines(ctx, body.lines, pad, first, lineH, () => a * 0.9, () => (1 - a) * 24);
      ctx.globalAlpha = 1;
      bottom = first - 92 * k;
    }
    if (d.title) {
      const size = (tall ? 112 : 100) * k;
      const title = fitText(ctx, d.title, { maxW: w - pad * 2, maxLines: tall ? 3 : 2, size, minSize: 68 * k, font: (s) => fc.type.title(700, s) });
      const lineH = Math.round(title.size * 1.08);
      const a = easeOutCubic(win(t, 0.25, 0.5));
      drawLines(ctx, title.lines, pad, bottom - (title.lines.length - 1) * lineH, lineH, () => a, () => (1 - a) * 36);
    }
    ctx.restore();
  },
};
