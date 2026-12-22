import type { CardType } from './types';
import { FACE_H, PAD, SANS, drawBase, drawLines, easeOutCubic, fitText, win } from './kit';

export interface StatementData {
  kicker: string;
  line: string;
  meta: string;
  title: string;
  body: string;
}

/** Big headline plus a short paragraph: the simplest card, and the old M1 placeholder face. */
export const statement: CardType<StatementData> = {
  id: 'statement',
  label: 'Statement',
  fields: [
    { key: 'title', label: 'Headline', kind: 'text' },
    { key: 'body', label: 'Body', kind: 'multiline' },
    { key: 'meta', label: 'Label (top right)', kind: 'text' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { kicker: '', line: '', meta: '', title: '2 of 5', body: '' },
  duration: () => 1.0,
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  draw(fc, d, _prep, t) {
    const { ctx, w, theme } = fc;
    drawBase(fc, d.meta);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.ink;
    const maxW = w - PAD * 2;
    const title = fitText(ctx, d.title, { maxW, maxLines: 4, size: 150, minSize: 84, font: (s) => `700 ${s}px ${SANS}` });
    const lineH = Math.round((title.size * 160) / 150);
    const a = (i: number) => easeOutCubic(win(t, 0.05 + i * 0.12, 0.5));
    const end = drawLines(ctx, title.lines, PAD, 190 + (140 * title.size) / 150, lineH, a, (i) => (1 - a(i)) * 40);
    ctx.fillStyle = theme.muted;
    const bodyTop = end + 20;
    const bodyLines = Math.max(1, Math.floor((FACE_H - 150 - bodyTop) / 68));
    const body = fitText(ctx, d.body, { maxW, maxLines: bodyLines, size: 50, minSize: 50, font: (s) => `400 ${s}px ${SANS}` });
    const b = easeOutCubic(win(t, 0.3, 0.5));
    drawLines(ctx, body.lines, PAD, bodyTop, 68, () => b, () => (1 - b) * 24);
  },
};
