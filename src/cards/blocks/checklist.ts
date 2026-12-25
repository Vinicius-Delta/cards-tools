import { clamp01, easeOutCubic, ellipsize, roundRect, win, withAlpha } from '../kit';
import type { SmallBlock } from './types';

export const MAX_CHECKS = 5;

// seconds: when each item comes in, when the first box is ticked, and the gap between ticks
const IN_START = 0.35;
const IN_STEP = 0.4;
const BOX_STEP = 0.08;
const TICK_START = 1.1;
const TICK_STEP = 0.6;
/** Box, check mark and strike of one item. */
const TICK_LENGTH = 0.55;
/** A short beat after the last item, so the list can be read before the next card. */
const BEAT = 0.6;

/** A list whose items arrive one by one: plain, numbered, or with boxes that get ticked. */
export const checklist: SmallBlock = {
  kind: 'checklist',
  label: 'Checklist',
  large: false,
  fields: [
    { key: 'listStyle', label: 'Style', kind: 'select', options: ['plain', 'numbered', 'checkbox'], optionLabels: ['Plain', 'Numbered', 'Checkbox'], segmented: true },
    { key: 'checks', label: 'Items', kind: 'list', itemLabel: 'Item', max: MAX_CHECKS, item: { key: '', label: 'Item', kind: 'text' } },
  ],
  defaults: { listStyle: 'checkbox', checks: ['Offline mode', 'Sync under 2 seconds', 'Keyboard shortcuts'] },
  duration(d) {
    const n = Math.min(MAX_CHECKS, d.checks.length);
    if (!n) return 0.5;
    const last = d.listStyle === 'checkbox' ? TICK_START + (n - 1) * TICK_STEP + TICK_LENGTH : IN_START + (n - 1) * IN_STEP + 0.4;
    return last + BEAT;
  },
  draw(fc, d, t, flow, col) {
    const { ctx, theme } = fc;
    const items: string[] = d.checks.slice(0, MAX_CHECKS);
    if (!items.length) return flow.y;
    const k = fc.type.k;
    const top = flow.after === 'title' ? flow.y + 10 : flow.after === null ? 180 : flow.y + 40;
    const row = Math.max(56, Math.min(fc.h > fc.w ? 150 : 124, (col.bottom - top) / items.length));
    const s = Math.min(1, row / 130);
    const numbered = d.listStyle === 'numbered';
    const ticks = d.listStyle === 'checkbox';
    const tx = col.x + (numbered ? 150 : ticks ? 106 : 60) * s;
    const size = (numbered ? 64 : 56) * k * s;

    if (fc.report) {
      ctx.font = fc.type.body(500, size);
      if (items.some((item) => ellipsize(ctx, item, col.x + col.w - tx) !== item)) fc.report.list = true;
      fc.report.packed = s;
    }

    items.forEach((item, i) => {
      const cy = top + row * i + row / 2;
      const a = easeOutCubic(win(t, ticks ? 0.25 + i * BOX_STEP : IN_START + i * IN_STEP, 0.4));
      if (a <= 0) return;
      const tickAt = TICK_START + i * TICK_STEP;
      const fill = ticks ? win(t, tickAt, 0.2) : 0;
      const mark = ticks ? easeOutCubic(win(t, tickAt + 0.08, 0.22)) : 0;
      const strike = ticks ? easeOutCubic(win(t, tickAt + 0.25, 0.3)) : 0;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate((1 - a) * -60, 0);
      if (numbered) {
        const r = 56 * s;
        ctx.fillStyle = theme.ink;
        ctx.beginPath();
        ctx.arc(col.x + r, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = theme.top;
        ctx.font = fc.type.body(700, 62 * s);
        ctx.textAlign = 'center';
        // a long list that runs over two cards goes on counting
        ctx.fillText(String((d.checkStart ?? 1) + i), col.x + r, cy + 22 * s);
        ctx.textAlign = 'left';
      } else if (ticks) {
        const box = 72 * s;
        const pop = 1 + 0.18 * Math.sin(Math.PI * win(t, tickAt, 0.35));
        ctx.save();
        ctx.translate(col.x + box / 2, cy);
        ctx.scale(pop, pop);
        roundRect(ctx, -box / 2, -box / 2, box, box, box / 4);
        if (fill > 0) {
          ctx.fillStyle = withAlpha(theme.ink, fill);
          ctx.fill();
        }
        ctx.lineWidth = 5 * s;
        ctx.strokeStyle = withAlpha(theme.ink, 0.45 + 0.55 * fill);
        ctx.stroke();
        if (mark > 0) {
          // the check mark is drawn as a stroke: first leg, then the second
          const k1 = clamp01(mark / 0.35);
          const k2 = clamp01((mark - 0.35) / 0.65);
          ctx.scale(s, s);
          ctx.beginPath();
          ctx.moveTo(-19, 2);
          ctx.lineTo(-19 + 13 * k1, 2 + 13 * k1);
          if (k2 > 0) ctx.lineTo(-6 + 26 * k2, 15 - 28 * k2);
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = theme.top;
          ctx.stroke();
        }
        ctx.restore();
      } else {
        ctx.fillStyle = theme.ink;
        ctx.beginPath();
        ctx.arc(col.x + 14 * s, cy, 13 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = fc.type.body(500, size);
      const label = ellipsize(ctx, item, col.x + col.w - tx);
      ctx.fillStyle = strike > 0.5 ? theme.muted : theme.ink;
      ctx.fillText(label, tx, cy + size * 0.34);
      if (strike > 0) {
        ctx.fillRect(tx - 4, cy - 1, (ctx.measureText(label).width + 8) * strike, 3);
      }
      ctx.restore();
    });
    return top + row * items.length;
  },
};
