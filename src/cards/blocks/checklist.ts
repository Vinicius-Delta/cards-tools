import { clamp01, easeOutCubic, ellipsize, roundRect, win, withAlpha, wrapLines } from '../kit';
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
/** Lines a long item may take before it loses its end. */
const MOST_LINES = 3;
/** From one line of an item to the next, against the size of its words. */
const LEADING = 1.2;
/** How much smaller the words may be set so that all of them stay. */
const SHRINK = [1, 0.95, 0.9, 0.85, 0.8, 0.75];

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
    const n = items.length;
    const avail = col.bottom - top;
    const row = Math.max(56, Math.min(fc.h > fc.w ? 150 : 124, avail / n));
    const numbered = d.listStyle === 'numbered';
    const ticks = d.listStyle === 'checkbox';

    /** The items set at `s` times their usual size, each in up to `most` lines. */
    const set = (s: number, most: number) => {
      const tx = col.x + (numbered ? 150 : ticks ? 106 : 60) * s;
      const size = (numbered ? 64 : 56) * k * s;
      const room = col.x + col.w - tx;
      ctx.font = fc.type.body(500, size);
      let cut = false;
      const lines = items.map((item) => {
        let all = most > 1 ? wrapLines(ctx, item, room) : [item];
        if (all.length > most) all = [...all.slice(0, most - 1), all.slice(most - 1).join(' ')];
        return all.map((line) => {
          const short = ellipsize(ctx, line, room);
          if (short !== line) cut = true;
          return short;
        });
      });
      const extra = lines.reduce((sum, l) => sum + Math.max(0, l.length - 1), 0);
      const lineH = size * LEADING;
      // the space between items gives way before the words do
      const pitch = Math.min(row, (avail - extra * lineH) / n);
      // the numbers' circles are taller than the words and the boxes, and must not touch
      return { s, tx, size, lines, cut, extra, lineH, pitch, fits: pitch >= Math.max(56, (numbered ? 122 : 96) * s) };
    };

    // A long item goes on to the next line, the words getting a little smaller if that keeps them all.
    // Only a card with no room for that cuts.
    const usual = Math.min(1, row / 130);
    let plan: ReturnType<typeof set> | undefined;
    for (const f of SHRINK) {
      const p = set(usual * f, MOST_LINES);
      if (p.fits && !p.cut) {
        plan = p;
        break;
      }
    }
    for (let most = MOST_LINES; !plan && most > 1; most--) {
      const p = set(usual, most);
      if (p.fits) plan = p;
    }
    plan ??= { ...set(usual, 1), pitch: row };
    const { s, tx, size, pitch, lineH } = plan;

    if (fc.report) {
      if (plan.cut) fc.report.list = true;
      fc.report.packed = s;
      fc.report.wrapped = plan.extra;
    }

    let next = top;
    items.forEach((_, i) => {
      const lines = plan.lines[i];
      // the box, number or dot sits by the first line
      const cy = next + pitch / 2;
      next += pitch + Math.max(0, lines.length - 1) * lineH;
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
      ctx.fillStyle = strike > 0.5 ? theme.muted : theme.ink;
      lines.forEach((line, j) => ctx.fillText(line, tx, cy + j * lineH + size * 0.34));
      if (strike > 0) {
        // one stroke that runs through the lines in turn
        const widths = lines.map((line) => ctx.measureText(line).width + 8);
        let left = widths.reduce((sum, w) => sum + w, 0) * strike;
        widths.forEach((w, j) => {
          if (left > 0) ctx.fillRect(tx - 4, cy + j * lineH - 1, Math.min(w, left), 3);
          left -= w;
        });
      }
      ctx.restore();
    });
    return next;
  },
};
