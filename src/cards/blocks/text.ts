import { drawLines, easeOutCubic, fitText, win } from '../kit';
import { readingTime } from './reading';
import type { SmallBlock } from './types';

export const text: SmallBlock = {
  kind: 'text',
  label: 'Text',
  large: false,
  fields: [{ key: 'body', label: 'Body', kind: 'multiline' }],
  defaults: { body: 'One sentence that backs it up.' },
  duration: (d) => readingTime(d.body),
  draw(fc, d, t, flow, col) {
    const { ctx, theme } = fc;
    if (!d.body) return flow.y;
    const k = fc.type.k;
    const baseline = flow.after === 'title' ? flow.y + 20 : flow.after === null ? 260 : flow.y + 90;
    const lineH = 68 * k;
    ctx.fillStyle = theme.muted;
    // the last line's letters end 20 under its baseline: that is all a line needs below it, and what
    // the layout sets aside for the text when a picture or a board sits above it
    const maxLines = Math.max(1, Math.floor((col.bottom - baseline - 20) / lineH + 1e-6) + 1);
    const body = fitText(ctx, d.body, { maxW: col.w, maxLines, size: 50 * k, minSize: 50 * k, font: (s) => fc.type.body(400, s) });
    if (body.cut && fc.report) fc.report.body = true;
    const a = easeOutCubic(win(t, 0.3, 0.5));
    drawLines(ctx, body.lines, col.x, baseline, lineH, () => a, () => (1 - a) * 24);
    return baseline + (body.lines.length - 1) * lineH + 20;
  },
};
