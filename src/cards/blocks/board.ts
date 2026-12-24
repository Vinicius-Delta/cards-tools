import { PAD, MONO, hash, roundRect } from '../kit';
import type { LargeBlock } from './types';

interface Row {
  left: string;
  right: string;
}

/** Longest text per column (tiles stay readable) and most rows the panel holds. */
const MAX_LEFT = 10;
const MAX_RIGHT = 12;
const MAX_ROWS = 6;

const CHARSET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-:/.';
const ROW_START = 0.45;
const ROW_STEP = 0.4;
const COL_STEP = 0.025;
const FLIP = 0.06;
const MIN_FLIPS = 4;
const FLIP_SPREAD = 7;

/** Accented capitals the tiles can also show (all present in the bundled mono font). */
const ACCENTED = 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ';

// NFC first: an accent typed or pasted as a separate mark must count as one letter.
const clean = (s: string): string => [...s.normalize('NFC').toUpperCase()].map((c) => (CHARSET.includes(c) || ACCENTED.includes(c) ? c : '-')).join('');

/** Rows as shown on the board: upper-cased, limited to the charset, cut to the column widths. */
const rowsOf = (d: { rows: Row[] }): Row[] =>
  d.rows.slice(0, MAX_ROWS).map((r) => ({ left: clean(r.left).slice(0, MAX_LEFT), right: clean(r.right).slice(0, MAX_RIGHT) }));

/** Number of flaps a given tile cycles through before landing on its character. */
function flipsFor(row: number, col: number, ch: string): number {
  if (ch === ' ') return 0;
  return MIN_FLIPS + (hash(`${row}:${col}`) % FLIP_SPREAD);
}

function charAt(target: string, steps: number, k: number): string {
  if (k <= 0) return ' ';
  if (k >= steps) return target;
  // an accented letter flips through the plain alphabet and lands with its accent
  const idx = CHARSET.indexOf(ACCENTED.includes(target) ? target.normalize('NFD')[0] : target);
  return CHARSET[(((idx - (steps - k)) % CHARSET.length) + CHARSET.length) % CHARSET.length];
}

/** Split-flap departure board: tiles cycle through the alphabet and settle row by row. */
export const board: LargeBlock = {
  kind: 'board',
  label: 'Board',
  large: true,
  fields: [
    {
      key: 'rows',
      label: 'Rows',
      kind: 'list',
      itemLabel: 'Row',
      max: 6,
      columns: '1fr 1fr',
      hint: 'Up to 10 letters on the left and 12 on the right.',
      item: {
        key: '',
        label: 'Row',
        kind: 'group',
        fields: [
          { key: 'left', label: 'Left', kind: 'text' },
          { key: 'right', label: 'Right', kind: 'text' },
        ],
      },
    },
  ],
  defaults: {
    rows: [
      { left: 'Sketch', right: 'W01' },
      { left: 'Beta', right: 'W06' },
    ],
  },
  duration(d) {
    const rows = rowsOf(d);
    const cols = Math.max(1, ...rows.map((r) => r.left.length + 1 + r.right.length));
    return ROW_START + (Math.max(1, rows.length) - 1) * ROW_STEP + cols * COL_STEP + (MIN_FLIPS + FLIP_SPREAD) * FLIP + 0.35;
  },
  top: (_d, landscape) => (landscape ? 440 : 560),
  lowest: (d, card) => {
    const rows = rowsOf(d);
    const cols = Math.max(1, ...rows.map((r) => r.left.length)) + 1 + Math.max(1, ...rows.map((r) => r.right.length));
    const tile = Math.min(card.w > card.h ? 88 : 66, Math.floor((card.w - PAD * 2 - 80 - (cols - 1) * 7) / cols));
    return card.h - 150 - (rows.length * Math.round(tile * 1.5) + (rows.length - 1) * 26 + 80);
  },
  draw(fc, d, _prep, t, box) {
    const { ctx } = fc;
    ctx.textBaseline = 'alphabetic';
    const rows = rowsOf(d);
    const lw = Math.max(1, ...rows.map((r) => r.left.length));
    const rw = Math.max(1, ...rows.map((r) => r.right.length));
    const cols = lw + 1 + rw;
    const gap = 7;
    const innerW = box.w - 80;
    const rowGap = 26;
    const byWidth = Math.floor((innerW - (cols - 1) * gap) / cols);
    const byHeight = Math.floor((box.h - 80 - (rows.length - 1) * rowGap) / Math.max(1, rows.length) / 1.5);
    const tileW = Math.max(8, Math.min(fc.w > fc.h ? 88 : 66, byWidth, byHeight));
    const tileH = Math.round(tileW * 1.5);
    const panelH = rows.length * tileH + (rows.length - 1) * rowGap + 80;
    const px = box.x;
    const py = box.y;
    const gridW = cols * tileW + (cols - 1) * gap;
    const x0 = px + (box.w - gridW) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 70;
    ctx.shadowOffsetY = 34;
    roundRect(ctx, px, py, box.w, panelH, 40);
    ctx.fillStyle = '#16171a';
    ctx.fill();
    ctx.restore();

    rows.forEach((row, ri) => {
      const y = py + 40 + ri * (tileH + rowGap);
      const cells = [...row.left.padEnd(lw), ' ', ...row.right.padEnd(rw)];
      cells.forEach((ch, ci) => {
        const x = x0 + ci * (tileW + gap);
        const isRight = ci > lw;
        const flips = flipsFor(ri, ci, ch);
        const start = ROW_START + ri * ROW_STEP + ci * COL_STEP;
        const elapsed = t - start;
        const color = isRight ? '#f4c24d' : '#f2efe6';
        if (flips === 0 || elapsed >= flips * FLIP) drawTile(ctx, x, y, tileW, tileH, ch, ch, null, color);
        else if (elapsed < 0) drawTile(ctx, x, y, tileW, tileH, ' ', ' ', null, color);
        else {
          const k = Math.floor(elapsed / FLIP);
          const f = elapsed / FLIP - k;
          drawTile(ctx, x, y, tileW, tileH, charAt(ch, flips, k), charAt(ch, flips, k + 1), f, color);
        }
      });
    });
  },
};

/**
 * One split-flap tile. `f` null = static showing `next`. Otherwise the top flap (showing `prev`)
 * folds down over [0, .5] and the bottom flap (showing `next`) falls into place over [.5, 1].
 */
function drawTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  prev: string,
  next: string,
  f: number | null,
  color: string,
): void {
  const mid = y + h / 2;
  const half = (ch: string, top: boolean, scaleY: number, shade: number): void => {
    ctx.save();
    ctx.translate(0, mid);
    ctx.scale(1, scaleY);
    ctx.translate(0, -mid);
    ctx.beginPath();
    ctx.rect(x, top ? y : mid, w, h / 2);
    ctx.clip();
    ctx.fillStyle = top ? '#2a2b30' : '#222327';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 9);
    ctx.fill();
    if (ch !== ' ') {
      ctx.fillStyle = color;
      ctx.font = `700 ${Math.round(h * 0.74)}px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(ch, x + w / 2, mid + h * 0.27);
    }
    if (shade > 0) {
      ctx.fillStyle = `rgba(0,0,0,${shade})`;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  };

  if (f === null) {
    half(next, true, 1, 0);
    half(next, false, 1, 0);
  } else {
    half(next, true, 1, 0.12); // revealed under the falling flap
    half(prev, false, 1, 0);
    if (f < 0.5) half(prev, true, 1 - f * 2, f * 0.9);
    else half(next, false, (f - 0.5) * 2, (1 - f) * 0.5);
  }
  // hinge
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(x, mid - 1.5, w, 3);
}
