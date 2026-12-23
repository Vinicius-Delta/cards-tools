import type { CardType } from './types';
import {
  FACE_H,
  PAD,
  SANS,
  clamp01,
  drawBase,
  drawLines,
  easeOutBack,
  easeOutCubic,
  ellipsize,
  fitText,
  roundRect,
  win,
  withAlpha,
} from './kit';

export interface ChipsData {
  kicker: string;
  line: string;
  meta: string;
  title: string;
  chips: { label: string; count: number }[];
  /** Optional second block: empty slots that fill in one by one. */
  slotsLabel: string;
  slots: string[];
}

const CHIP_START = 0.25;
const CHIP_STEP = 0.11;
const CHIP_POP = 0.45;
const SLOT_STEP = 0.18;
const SLOT_POP = 0.35;

/** Tech-stack chips with count badges that pop in and count up, plus an optional row of slots. */
export const chips: CardType<ChipsData> = {
  id: 'chips',
  label: 'Chips',
  fields: [
    { key: 'title', label: 'Headline', kind: 'text' },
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
    { key: 'slotsLabel', label: 'Title', kind: 'text', fold: 'Slots' },
    { key: 'slots', label: 'Slots', kind: 'list', itemLabel: 'Slot', fold: 'Slots', item: { key: '', label: 'Name', kind: 'text' } },
    { key: 'meta', label: 'Label (top right)', kind: 'text' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: {
    kicker: '',
    line: '',
    meta: '',
    title: 'The stack',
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
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  draw(fc, d, _prep, t) {
    const { ctx, w, theme } = fc;
    drawBase(fc, d.meta);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    ctx.fillStyle = theme.ink;
    const maxW = w - PAD * 2;
    const title = fitText(ctx, d.title, { maxW, maxLines: 3, size: 128, minSize: 76, font: (s) => `700 ${s}px ${SANS}` });
    const ta = easeOutCubic(win(t, 0.0, 0.5));
    const titleEnd = drawLines(
      ctx,
      title.lines,
      PAD,
      190 + (120 * title.size) / 128,
      Math.round((title.size * 136) / 128),
      () => ta,
      () => (1 - ta) * 36,
    );

    // --- layout: everything scales by k so a long chip list plus the slots row still fits ---------
    const top = Math.max(titleEnd + 30, 560);
    const bottomLimit = FACE_H - 190;
    const perRow = Math.min(6, Math.max(1, d.slots.length));
    const slotRows = Math.ceil(d.slots.length / perRow);
    interface Placed {
      x: number;
      y: number;
      cw: number;
      label: string;
      labelW: number;
    }
    const plan = (k: number): { chips: Placed[]; chipsBottom: number; bottom: number } => {
      const chipH = 112 * k;
      const badgeD = 66 * k;
      ctx.font = `600 ${50 * k}px ${SANS}`;
      let x = PAD;
      let y = top;
      const chips: Placed[] = d.chips.map((chip) => {
        const extra = 44 * k + (chip.count >= 0 ? 22 * k + badgeD : 0) + 30 * k;
        const label = ellipsize(ctx, chip.label, maxW - extra);
        const labelW = ctx.measureText(label).width;
        const cw = extra + labelW;
        if (x + cw > w - PAD && x > PAD) {
          x = PAD;
          y += chipH + 26 * k;
        }
        const placed = { x, y, cw, label, labelW };
        x += cw + 22 * k;
        return placed;
      });
      const chipsBottom = d.chips.length ? y + chipH : top;
      const bottom = d.slots.length
        ? chipsBottom + 96 * k + 40 * k + slotRows * 128 * k + (slotRows - 1) * 34 * k
        : chipsBottom;
      return { chips, chipsBottom, bottom };
    };
    let k = 1;
    let layout = plan(k);
    while (layout.bottom > bottomLimit && k > 0.5) {
      k = Math.round((k - 0.05) * 100) / 100;
      layout = plan(k);
    }
    const chipH = 112 * k;
    const badgeD = 66 * k;

    // --- chips ---------------------------------------------------------------------------------
    d.chips.forEach((chip, i) => {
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
      ctx.font = `600 ${50 * k}px ${SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText(label, 44 * k, chipH / 2 + 18 * k);
      if (chip.count >= 0) {
        const bx = 44 * k + labelW + 22 * k + badgeD / 2;
        ctx.beginPath();
        ctx.arc(bx, chipH / 2, badgeD / 2, 0, Math.PI * 2);
        ctx.fillStyle = theme.ink;
        ctx.fill();
        ctx.fillStyle = theme.top;
        ctx.font = `700 ${34 * k}px ${SANS}`;
        ctx.textAlign = 'center';
        const n = Math.round(chip.count * easeOutCubic(win(t, start + 0.12, 0.6)));
        ctx.fillText(String(n), bx, chipH / 2 + 12 * k);
      }
      ctx.restore();
    });

    // --- slots ---------------------------------------------------------------------------------
    if (d.slots.length) {
      const chipsEnd = CHIP_START + CHIP_STEP * Math.max(0, d.chips.length - 1) + CHIP_POP;
      const labelY = layout.chipsBottom + 96 * k;
      const la = easeOutCubic(win(t, chipsEnd - 0.2, 0.4));
      if (d.slotsLabel && la > 0) {
        ctx.save();
        ctx.globalAlpha = la;
        ctx.fillStyle = theme.muted;
        ctx.font = `600 30px ${SANS}`;
        ctx.textAlign = 'left';
        ctx.letterSpacing = '5px';
        ctx.fillText(ellipsize(ctx, d.slotsLabel.toUpperCase(), maxW), PAD, labelY);
        ctx.restore();
      }
      const r = 64 * k;
      const step = Math.min(168 * k, (maxW - r * 2) / Math.max(1, perRow - 1));
      d.slots.forEach((name, i) => {
        const row = Math.floor(i / perRow);
        const col = i % perRow;
        const cx = PAD + r + col * step;
        const cy = labelY + 40 * k + r + row * (r * 2 + 34 * k);
        ctx.save();
        ctx.globalAlpha = la;
        ctx.setLineDash([12, 10]);
        ctx.lineWidth = 4;
        ctx.strokeStyle = withAlpha(theme.ink, 0.5);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        const p = win(t, chipsEnd + i * SLOT_STEP, SLOT_POP);
        if (p > 0) {
          const s = easeOutBack(p);
          ctx.beginPath();
          ctx.arc(cx, cy, (r - 8 * k) * s, 0, Math.PI * 2);
          ctx.fillStyle = theme.ink;
          ctx.fill();
          ctx.globalAlpha = clamp01(p * 2);
          ctx.fillStyle = theme.top;
          ctx.font = `700 ${40 * k}px ${SANS}`;
          ctx.textAlign = 'center';
          ctx.fillText(name.slice(0, 2).toUpperCase(), cx, cy + 14 * k);
          ctx.globalAlpha = 1;
        }
      });
    }
  },
};
