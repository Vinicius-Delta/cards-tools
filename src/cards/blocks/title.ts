import { drawLines, easeOutCubic, fitText, win } from '../kit';
import { readingTime } from './reading';
import type { BlockKind, SmallBlock } from './types';

/** Headline size, and the first-baseline offset and line height that go with it. */
const STYLES: Record<number, { min: number; off: number; line: number; lines: number }> = {
  150: { min: 84, off: 140, line: 160, lines: 4 },
  128: { min: 76, off: 120, line: 136, lines: 3 },
  120: { min: 68, off: 112, line: 130, lines: 3 },
  118: { min: 66, off: 110, line: 126, lines: 3 },
  104: { min: 64, off: 100, line: 112, lines: 2 },
};

/** As good as no limit: the room on the card is what stops a long headline. */
const ANY_LINES = 60;

/** The headline is bigger the less it shares the card with. */
export function titleSize(blocks: BlockKind[], split: boolean): number {
  if (split) return 120;
  if (blocks.includes('device') || blocks.includes('image') || blocks.includes('compare')) return 104;
  if (blocks.includes('badge') || blocks.includes('board')) return 118;
  return blocks.some((b) => b === 'chips' || b === 'checklist' || b === 'stat') ? 128 : 150;
}

export const title = (size: number, lines?: number): SmallBlock => ({
  kind: 'title',
  label: 'Title',
  large: false,
  fields: [{ key: 'title', label: 'Headline', kind: 'text' }],
  defaults: { title: 'Headline' },
  duration: (d) => readingTime(d.title),
  draw(fc, d, t, flow, col) {
    const { ctx, theme } = fc;
    if (!d.title) return flow.y;
    const s = STYLES[size];
    const k = fc.type.k;
    ctx.fillStyle = theme.ink;
    const usual = lines ?? s.lines;
    // `from` is the biggest size tried, `down` the smallest
    const firstAt = (at: number): number => (flow.after === null ? 190 + (s.off * at) / size : flow.y + at * 0.95);
    const lineAt = (at: number): number => Math.round((at * s.line) / size);
    const fitted = (maxLines: number, from = size * k, down = s.min * k) => {
      const fit = fitText(ctx, d.title, { maxW: col.w, maxLines, size: from, minSize: down, font: (n) => fc.type.title(700, n) });
      const first = firstAt(fit.size);
      const lineH = lineAt(fit.size);
      return { ...fit, first, lineH, end: first + fit.lines.length * lineH };
    };
    let fit = fitted(usual);
    // a headline that would be cut takes more lines, as far as there is room
    if (fit.cut && col.grow) {
      const limit = col.room ?? col.bottom;
      const above = col.above ?? Infinity;
      const min = s.min * k;
      // all of it, at the biggest size at which it fits the room
      let whole: ReturnType<typeof fitted> | undefined;
      for (let at = size * k; at >= min && !whole; at -= 4) {
        // no more lines than the room holds: a longer wrap is refused below whatever it says
        const lines = Math.min((limit - firstAt(at)) / lineAt(at), (above - firstAt(at)) / lineAt(at) + 1);
        const f = fitted(Math.max(1, Math.min(ANY_LINES, Math.floor(lines))), at, at);
        if (!f.cut && f.end <= limit && f.end - f.lineH <= above) whole = f;
      }
      if (whole) fit = whole;
      else {
        // else the smallest size, with as many lines as the room takes
        const small = fitted(1, min, min);
        const n = Math.floor(Math.min((limit - small.first) / small.lineH, (above - small.first) / small.lineH + 1));
        if (n > usual) fit = fitted(n, min, min);
      }
    }
    if (fc.report) {
      fc.report.size = fit.size;
      if (fit.cut) fc.report.title = true;
    }
    ctx.font = fc.type.title(700, fit.size);
    const first = fit.first;
    const a = easeOutCubic(win(t, 0.0, 0.5));
    col.settled?.(first + (fit.lines.length - 1) * fit.lineH);
    return drawLines(ctx, fit.lines, col.x, first, fit.lineH, () => a, () => (1 - a) * 36);
  },
});
