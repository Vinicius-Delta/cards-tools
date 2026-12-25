import { easeOutCubic, fitText, win } from '../kit';
import type { SmallBlock } from './types';

function formatStat(value: number, n: number): string {
  const decimals = (String(value).split('.')[1] ?? '').length;
  return decimals ? n.toFixed(decimals) : String(Math.round(n));
}

/** Height of the figures as a part of the font size. */
const CAP = 0.76;
const GAP = 56;

/**
 * A big number that counts up, with what it means under it. Under a headline it keeps to the left
 * edge; alone on the card the two sit in the middle of it.
 */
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
    const alone = !!col.alone;
    // it makes room for a large block, or a third block
    const most = (alone ? 400 : col.large ? (col.split ? 300 : 240) : (col.blocks ?? 2) > 2 ? 300 : 400) * k;
    const labelSize = (most < 300 * k ? 56 : most < 400 * k ? 64 : 76) * k;
    const lineH = labelSize * 1.25;
    // under a headline the number starts close to it: the headline's end leaves room of its own
    const start = flow.after === 'title' ? flow.y + 30 : flow.after === null ? 170 : flow.y + 60;
    const a = easeOutCubic(win(t, 0.25, 0.5));
    const value = d.stat.value * easeOutCubic(win(t, 0.5, 1.2));
    ctx.save();
    ctx.globalAlpha = a;

    const label = String(d.stat.label ?? '').trim();
    const words = label ? fitText(ctx, label, { maxW: col.w, maxLines: 2, size: labelSize, minSize: 36, step: 4, font: (s) => fc.type.body(500, s) }) : null;
    const labelH = words ? GAP + words.size + (words.lines.length - 1) * lineH : 0;

    // size the number for its final text so it does not jitter while counting up
    const finalText = `${formatStat(d.stat.value, d.stat.value)}${d.stat.suffix}`;
    const room = alone ? fc.h - 270 - labelH : col.bottom - start - labelH;
    let size = Math.max(64, Math.min(most, room / CAP));
    const set = (): number => {
      ctx.letterSpacing = `${(-size * 0.025).toFixed(1)}px`;
      ctx.font = fc.type.title(700, size);
      return ctx.measureText(finalText).width;
    };
    let width = set();
    if (width > col.w) {
      size *= col.w / width;
      width = set();
    }

    if (fc.report) {
      fc.report.size = size;
      if (words?.cut) fc.report.list = true;
    }

    // alone: the middle of what the header and footer leave free
    const top = alone ? Math.max(170, (140 + fc.h - 130 - size * CAP - labelH) / 2) : start;
    const middle = col.x + col.w / 2;
    const baseline = top + size * CAP;
    ctx.fillStyle = theme.ink;
    // the figures have some air of their own on the left, taken back so that they line up with the text
    ctx.fillText(`${formatStat(d.stat.value, value)}${d.stat.suffix}`, alone ? middle - width / 2 : col.x - size * 0.035, baseline);
    ctx.letterSpacing = '0px';

    let y = baseline;
    if (words) {
      ctx.fillStyle = theme.muted;
      ctx.font = fc.type.body(500, words.size);
      ctx.textAlign = alone ? 'center' : 'left';
      words.lines.forEach((line, i) => ctx.fillText(line, alone ? middle : col.x, baseline + GAP + words.size * 0.8 + i * lineH));
      y += labelH;
    }
    ctx.restore();
    return y + 30;
  },
};
