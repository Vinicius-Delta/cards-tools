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

/** Lines a headline may take rather than be cut, where the card has room for them. */
const LONG_LINES = 6;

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
    const fitted = (maxLines: number, from = size * k, down = s.min * k) => {
      const fit = fitText(ctx, d.title, { maxW: col.w, maxLines, size: from, minSize: down, font: (n) => fc.type.title(700, n) });
      const first = flow.after === null ? 190 + (s.off * fit.size) / size : flow.y + fit.size * 0.95;
      const lineH = Math.round((fit.size * s.line) / size);
      return { ...fit, first, lineH, end: first + fit.lines.length * lineH };
    };
    let fit = fitted(usual);
    // a headline that would be cut takes more lines, as far as there is room: at the biggest size
    // that shows it whole, or else at the smallest with as much of it as fits
    if (fit.cut && col.grow) {
      const clear = (f: ReturnType<typeof fitted>): boolean => f.end <= (col.room ?? col.bottom) && f.end - f.lineH <= (col.above ?? Infinity);
      for (let at = size * k; at >= s.min * k; at -= 4) {
        const whole = fitted(LONG_LINES, at, at);
        if (!whole.cut && clear(whole)) {
          fit = whole;
          break;
        }
      }
      for (let n = LONG_LINES; fit.cut && n > usual; n--) {
        const longer = fitted(n, fit.size, s.min * k);
        if (clear(longer)) fit = longer;
      }
    }
    if (fit.cut && fc.report) fc.report.title = true;
    ctx.font = fc.type.title(700, fit.size);
    const first = fit.first;
    const a = easeOutCubic(win(t, 0.0, 0.5));
    col.settled?.(first + (fit.lines.length - 1) * fit.lineH);
    return drawLines(ctx, fit.lines, col.x, first, fit.lineH, () => a, () => (1 - a) * 36);
  },
});
