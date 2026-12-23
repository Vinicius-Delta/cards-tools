import type { CardType } from './types';
import { FACE_H, PAD, drawBase, drawLines, easeOutCubic, fitText, win } from './kit';

export interface StatementData {
  kicker: string;
  line: string;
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
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { kicker: '', line: '', title: '2 of 5', body: '' },
  duration: () => 1.0,
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  draw(fc, d, _prep, t) {
    const { ctx, w, theme } = fc;
    drawBase(fc);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.ink;
    const maxW = w - PAD * 2;
    const title = fitText(ctx, d.title, { maxW, maxLines: 4, size: 150 * fc.type.k, minSize: 84 * fc.type.k, font: (s) => fc.type.title(700, s) });
    const lineH = Math.round((title.size * 160) / 150);
    const a = (i: number) => easeOutCubic(win(t, 0.05 + i * 0.12, 0.5));
    const end = drawLines(ctx, title.lines, PAD, 190 + (140 * title.size) / 150, lineH, a, (i) => (1 - a(i)) * 40);
    ctx.fillStyle = theme.muted;
    const bodyTop = end + 20;
    const bodyLineH = 68 * fc.type.k;
    const bodyLines = Math.max(1, Math.floor((FACE_H - 150 - bodyTop) / bodyLineH));
    const body = fitText(ctx, d.body, { maxW, maxLines: bodyLines, size: 50 * fc.type.k, minSize: 50 * fc.type.k, font: (s) => fc.type.body(400, s) });
    const b = easeOutCubic(win(t, 0.3, 0.5));
    drawLines(ctx, body.lines, PAD, bodyTop, bodyLineH, () => b, () => (1 - b) * 24);
  },
};
