import { clamp01, easeOutBack, easeOutCubic, ellipsize, roundRect, win, withAlpha } from '../kit';
import type { SmallBlock } from './types';

interface Chip {
  label: string;
  count: number;
}

const CHIP_START = 0.25;
const CHIP_STEP = 0.11;
const CHIP_POP = 0.45;
const SLOT_STEP = 0.18;
const SLOT_POP = 0.35;

/** Tech-stack pills with count badges that pop in and count up, plus an optional second group. */
export const chips: SmallBlock = {
  kind: 'chips',
  label: 'Chips',
  large: false,
  fields: [
    {
      key: 'chips',
      label: 'Chips',
      kind: 'list',
      itemLabel: 'Chip',
      columns: '1fr 64px',
      hint: 'Leave the count empty to hide it.',
      item: {
        key: '',
        label: 'Chip',
        kind: 'group',
        fields: [
          { key: 'label', label: 'Name', kind: 'text' },
          { key: 'count', label: 'Count', kind: 'number', min: 0, step: 1, emptyValue: -1 },
        ],
      },
    },
    { key: 'slotsLabel', label: 'Title', kind: 'text', block: 'Second group' },
    { key: 'slots', label: 'Names', kind: 'list', itemLabel: 'Name', block: 'Second group', item: { key: '', label: 'Name', kind: 'text' } },
  ],
  defaults: {
    chips: [
      { label: 'TypeScript', count: 12 },
      { label: 'React', count: 8 },
      { label: 'Three.js', count: 3 },
    ],
    slotsLabel: '',
    slots: [],
  },
  duration(d) {
    const chipsEnd = CHIP_START + CHIP_STEP * Math.max(0, d.chips.length - 1) + CHIP_POP;
    const slotsEnd = d.slots.length ? SLOT_STEP * (d.slots.length - 1) + SLOT_POP + 0.15 : 0;
    return chipsEnd + slotsEnd + 0.2;
  },
  draw(fc, d, t, flow, col) {
    const { ctx, theme } = fc;
    const maxW = col.w;
    interface Placed {
      x: number;
      y: number;
      cw: number;
      label: string;
      labelW: number;
    }
    // --- layout: everything scales by k so a long chip list plus the slots row still fits ---------
    const below = flow.after === 'title';
    // under a headline the pills start no higher than the middle of a portrait card
    const top = below ? Math.max(flow.y + 30, fc.h > fc.w ? 560 : 0) : flow.after === null ? 220 : flow.y + 60;
    const bottomLimit = col.bottom - 40;
    interface Placed {
      x: number;
      y: number;
      cw: number;
      label: string;
      labelW: number;
    }
    /** Pills in rows from `y`: returns their places and the bottom of the last row. */
    const rows = (items: { label: string; badge: boolean }[], y0: number, k: number): { placed: Placed[]; bottom: number } => {
      const chipH = 112 * k;
      const badgeD = 66 * k;
      ctx.font = fc.type.body(600, 50 * k);
      let x = col.x;
      let y = y0;
      const placed: Placed[] = items.map((item) => {
        const extra = 44 * k + (item.badge ? 22 * k + badgeD : 14 * k) + 30 * k;
        const label = ellipsize(ctx, item.label, maxW - extra);
        const labelW = ctx.measureText(label).width;
        const cw = extra + labelW;
        if (x + cw > col.x + maxW && x > col.x) {
          x = col.x;
          y += chipH + 26 * k;
        }
        const at = { x, y, cw, label, labelW };
        x += cw + 22 * k;
        return at;
      });
      return { placed, bottom: items.length ? y + chipH : y0 };
    };
    const plan = (k: number): { chips: Placed[]; slots: Placed[]; chipsBottom: number; bottom: number } => {
      const main = rows(d.chips.map((c: Chip) => ({ label: c.label, badge: c.count >= 0 })), top, k);
      // the second group: its title, then the same pills with full names, dashed
      const slots = rows(d.slots.map((name: string) => ({ label: name, badge: false })), main.bottom + 136 * k, k);
      return { chips: main.placed, slots: slots.placed, chipsBottom: main.bottom, bottom: d.slots.length ? slots.bottom : main.bottom };
    };
    let k = fc.type.k;
    let layout = plan(k);
    while (layout.bottom > bottomLimit && k > 0.5) {
      k = Math.round((k - 0.05) * 100) / 100;
      layout = plan(k);
    }
    const chipH = 112 * k;
    const badgeD = 66 * k;
    if (fc.report) {
      if (layout.chips.some((c, i) => c.label !== d.chips[i].label) || layout.slots.some((c, i) => c.label !== d.slots[i])) fc.report.list = true;
      fc.report.packed = k / fc.type.k;
    }

    // --- chips ---------------------------------------------------------------------------------
    d.chips.forEach((chip: Chip, i: number) => {
      const { x, y, cw, label, labelW } = layout.chips[i];
      const start = CHIP_START + i * CHIP_STEP;
      const p = win(t, start, CHIP_POP);
      if (p <= 0) return;
      const sc = 0.55 + 0.45 * easeOutBack(p);
      ctx.save();
      ctx.globalAlpha = clamp01(p * 2.5);
      ctx.translate(x + cw / 2, y + chipH / 2);
      ctx.scale(sc, sc);
      ctx.translate(-cw / 2, -chipH / 2);
      roundRect(ctx, 0, 0, cw, chipH, chipH / 2);
      ctx.fillStyle = withAlpha(theme.ink, 0.1);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = withAlpha(theme.ink, 0.38);
      ctx.stroke();
      ctx.fillStyle = theme.ink;
      ctx.font = fc.type.body(600, 50 * k);
      ctx.textAlign = 'left';
      ctx.fillText(label, 44 * k, chipH / 2 + 18 * k);
      if (chip.count >= 0) {
        const bx = 44 * k + labelW + 22 * k + badgeD / 2;
        ctx.beginPath();
        ctx.arc(bx, chipH / 2, badgeD / 2, 0, Math.PI * 2);
        ctx.fillStyle = theme.ink;
        ctx.fill();
        ctx.fillStyle = theme.top;
        ctx.font = fc.type.body(700, 34 * k);
        ctx.textAlign = 'center';
        const n = Math.round(chip.count * easeOutCubic(win(t, start + 0.12, 0.6)));
        ctx.fillText(String(n), bx, chipH / 2 + 12 * k);
      }
      ctx.restore();
    });

    // --- the second group ----------------------------------------------------------------------
    if (d.slots.length) {
      const chipsEnd = CHIP_START + CHIP_STEP * Math.max(0, d.chips.length - 1) + CHIP_POP;
      const labelY = layout.chipsBottom + 96 * k;
      const la = easeOutCubic(win(t, chipsEnd - 0.2, 0.4));
      if (d.slotsLabel && la > 0) {
        ctx.save();
        ctx.globalAlpha = la;
        ctx.fillStyle = theme.muted;
        ctx.font = fc.type.body(600, 30 * fc.type.k);
        ctx.textAlign = 'left';
        ctx.letterSpacing = '5px';
        ctx.fillText(ellipsize(ctx, d.slotsLabel.toUpperCase(), maxW), col.x, labelY);
        ctx.restore();
      }
      layout.slots.forEach(({ x, y, cw, label }, i) => {
        const p = win(t, chipsEnd + i * SLOT_STEP, SLOT_POP);
        if (p <= 0) return;
        const sc = 0.55 + 0.45 * easeOutBack(p);
        ctx.save();
        ctx.globalAlpha = clamp01(p * 2.5);
        ctx.translate(x + cw / 2, y + chipH / 2);
        ctx.scale(sc, sc);
        ctx.translate(-cw / 2, -chipH / 2);
        roundRect(ctx, 0, 0, cw, chipH, chipH / 2);
        ctx.setLineDash([12, 10]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = withAlpha(theme.ink, 0.5);
        ctx.stroke();
        ctx.fillStyle = theme.muted;
        ctx.font = fc.type.body(600, 50 * k);
        ctx.textAlign = 'left';
        ctx.fillText(label, 44 * k, chipH / 2 + 18 * k);
        ctx.restore();
      });
    }
    return layout.bottom;
  },
};
