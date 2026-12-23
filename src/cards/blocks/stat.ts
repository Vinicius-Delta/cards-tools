import { easeOutCubic, ellipsize, fitText, win } from '../kit';
import type { SmallBlock } from './types';

function formatStat(value: number, n: number): string {
  const decimals = (String(value).split('.')[1] ?? '').length;
  return decimals ? n.toFixed(decimals) : String(Math.round(n));
}

/** A big number that counts up, with what it means beside it (below it in a narrow column). */
export const stat: SmallBlock = {
  kind: 'stat',
  label: 'Stat',
  large: false,
  fields: [
    {
      key: 'stat',
      label: 'Big number',
      kind: 'group',
      columns: '64px 48px 1fr',
      fields: [
        { key: 'value', label: 'Number', kind: 'number' },
        { key: 'suffix', label: 'Unit', kind: 'text' },
        { key: 'label', label: 'What it means', kind: 'text' },
      ],
    },
  ],
  defaults: { stat: { value: 58, suffix: 's', label: 'to first value' } },
  duration: () => 1.7,
  draw(fc, d, t, flow, col) {
    const { ctx, theme } = fc;
    const k = fc.type.k;
    const size = (col.split ? 180 : 150) * k;
    const baseline = flow.after === 'title' ? flow.y + (col.split ? 210 : 150) : flow.after === null ? 200 + size : flow.y + 40 + size * 0.8;
    const a = easeOutCubic(win(t, 0.25, 0.5));
    const value = d.stat.value * easeOutCubic(win(t, 0.5, 1.2));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = theme.ink;
    // size the number for its final text so it does not jitter while counting up
    const finalText = `${formatStat(d.stat.value, d.stat.value)}${d.stat.suffix}`;
    fitText(ctx, finalText, { maxW: col.split ? col.w : col.w * 0.62, maxLines: 1, size, minSize: 64, step: 6, font: (s) => fc.type.title(700, s) });
    ctx.fillText(`${formatStat(d.stat.value, value)}${d.stat.suffix}`, col.x, baseline);
    const width = ctx.measureText(finalText).width;
    ctx.fillStyle = theme.muted;
    ctx.font = fc.type.body(500, 40 * k);
    if (col.split) ctx.fillText(ellipsize(ctx, d.stat.label, col.w), col.x, baseline + 70);
    else ctx.fillText(ellipsize(ctx, d.stat.label, col.w - width - 28), col.x + width + 28, baseline - 6);
    ctx.restore();
    return baseline + (col.split ? 90 : 30);
  },
};
