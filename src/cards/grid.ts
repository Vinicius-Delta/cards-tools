/**
 * Other cards of the deck side by side on one card. Each cell is a card drawn whole by its own type, so
 * an edit of that card shows here too: the grid keeps their ids and `cardSpec` puts the cards in their
 * place. A fixed layout, without blocks.
 */
import { luminance } from '../project/color';
import type { BlockKind } from './blocks';
import { rendererFor } from './index';
import { BRAND_SIZE, ellipsize } from './kit';
import { animationsIn } from './picture';
import { shapeOf, type CardType, type FaceContext } from './types';
import type { FaceTheme } from '../engine/types';

export const GRID_MIN = 2;
export const GRID_MAX = 9;
export const GRID_GAP_COLOR = '#1d1c1a';

/** A linked card as the grid draws it. */
export interface GridCell {
  type: string;
  blocks?: BlockKind[];
  data: Record<string, unknown>;
  theme: FaceTheme;
}

export interface GridData {
  /** The ids of the cards shown, in order; ids of cards no longer there are passed over. */
  cells: string[];
  /** The color set whose color fills the gaps, by name; '' is the dark of the card's edge. */
  gap: string;
  kicker: string;
  line: string;
  /** Filled in by `cardSpec`: the cards behind the ids, and the gap color. */
  linked?: GridCell[];
  gapColor?: string;
}

type Place = [x: number, y: number, w: number, h: number];

const even = (cols: number, rows: number): Place[] => Array.from({ length: cols * rows }, (_, i) => [(i % cols) / cols, Math.floor(i / cols) / rows, 1 / cols, 1 / rows]);
const sixth: Place[] = [[0, 0, 2 / 3, 2 / 3], [2 / 3, 0, 1 / 3, 1 / 3], [2 / 3, 1 / 3, 1 / 3, 1 / 3], [0, 2 / 3, 1 / 3, 1 / 3], [1 / 3, 2 / 3, 1 / 3, 1 / 3], [2 / 3, 2 / 3, 1 / 3, 1 / 3]];
const seven: Place[] = [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.25, 0.25], [0.75, 0.5, 0.25, 0.25], [0.5, 0.75, 0.25, 0.25], [0.75, 0.75, 0.25, 0.25]];

/** Where the cells go, as parts of the card, by how many there are: on a tall card and on a wide one. */
const LAYOUTS: Record<'tall' | 'wide', Place[][]> = {
  tall: [
    [],
    even(1, 1),
    even(1, 2),
    [[0, 0, 1, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
    even(2, 2),
    [[0, 0, 1, 0.5], [0, 0.5, 0.5, 0.25], [0.5, 0.5, 0.5, 0.25], [0, 0.75, 0.5, 0.25], [0.5, 0.75, 0.5, 0.25]],
    sixth,
    seven,
    even(2, 4),
    even(3, 3),
  ],
  wide: [
    [],
    even(1, 1),
    even(2, 1),
    [[0, 0, 0.5, 1], [0.5, 0, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
    even(2, 2),
    [[0, 0, 0.5, 1], [0.5, 0, 0.25, 0.5], [0.75, 0, 0.25, 0.5], [0.5, 0.5, 0.25, 0.5], [0.75, 0.5, 0.25, 0.5]],
    sixth,
    seven,
    even(4, 2),
    even(3, 3),
  ],
};

const MARGIN = 24;
const GAP = 18;
const RADIUS = 40;
/** The room over the cells for the project name, on a grid that goes out by itself. */
const NAMED_HEAD = 150;

/** The cells' places on a card of w x h, in its pixels. */
export function gridBoxes(count: number, w: number, h: number, head = MARGIN): { x: number; y: number; w: number; h: number }[] {
  const places = LAYOUTS[w > h ? 'wide' : 'tall'][Math.min(count, GRID_MAX)];
  const across = w - 2 * MARGIN + GAP;
  const down = h - head - MARGIN + GAP;
  return places.map(([x, y, pw, ph]) => {
    const left = Math.round(MARGIN + x * across);
    const top = Math.round(head + y * down);
    return { x: left, y: top, w: Math.round(MARGIN + (x + pw) * across - GAP) - left, h: Math.round(head + (y + ph) * down - GAP) - top };
  });
}

interface Prepared {
  cells: { prepared: unknown; face?: HTMLCanvasElement; key?: string }[];
}

const linkedOf = (d: GridData): GridCell[] => (d.linked ?? []).slice(0, GRID_MAX);

const dataOf = (cell: GridCell): { type: CardType<Record<string, unknown>>; data: Record<string, unknown> } => {
  const type = rendererFor(cell);
  return { type, data: { ...(type.defaults as Record<string, unknown>), ...cell.data } };
};

/** The faces cells are drawn on before they are scaled in, one for each size: a new one each time is slow. */
const scratches = new Map<string, HTMLCanvasElement>();

function scratchOf(w: number, h: number): HTMLCanvasElement {
  const key = `${w}x${h}`;
  let canvas = scratches.get(key);
  if (!canvas) {
    if (scratches.size >= 8) scratches.clear();
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    scratches.set(key, canvas);
  }
  return canvas;
}

/** Card `cell` whole, at time `t` of its reveal, on a canvas the size of its place. */
function drawCell(fc: FaceContext, cell: GridCell, prepared: unknown, w: number, h: number, t: number, into: HTMLCanvasElement): void {
  const { type, data } = dataOf(cell);
  const own = shapeOf(type, data);
  // a card with a shape of its own keeps it; the others take the shape of their place
  const size = own ?? (w > h ? { w: 1800, h: Math.round((1800 * h) / w) } : { w: 1200, h: Math.round((1200 * h) / w) });
  const scratch = scratchOf(size.w, size.h);
  const ctx = scratch.getContext('2d')!;
  ctx.reset();
  const loop = type.loop?.(data);
  type.draw({ ctx, w: size.w, h: size.h, theme: cell.theme, type: fc.type, brand: fc.brand, footer: '', bare: true, index: 0, total: 1, clock: loop ? loop.still : fc.clock }, data, prepared, t);
  if (into.width !== w || into.height !== h) {
    into.width = w;
    into.height = h;
  }
  const out = into.getContext('2d')!;
  out.reset();
  out.imageSmoothingQuality = 'high';
  if (!own) {
    out.drawImage(scratch, 0, 0, w, h);
    return;
  }
  const k = Math.min(w / size.w, h / size.h);
  const [cw, ch] = [size.w * k, size.h * k];
  out.beginPath();
  out.roundRect((w - cw) / 2, (h - ch) / 2, cw, ch, own.radius * k);
  out.clip();
  out.drawImage(scratch, (w - cw) / 2, (h - ch) / 2, cw, ch);
}

export const grid: CardType<GridData> = {
  id: 'grid',
  label: 'Grid card',
  fields: [
    { key: 'cells', label: 'Cards', kind: 'list', itemLabel: 'Card', max: GRID_MAX, item: { key: '', label: 'Card', kind: 'text' } },
    { key: 'gap', label: 'Gap color', kind: 'text' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { cells: [], gap: '', kicker: '', line: '' },
  // the cells come in together: the grid takes as long as the slowest of them
  duration: (d) =>
    Math.max(
      1,
      ...linkedOf(d).map((cell) => {
        const { type, data } = dataOf(cell);
        return type.duration(data);
      }),
    ),
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  slowsExport: (d) =>
    linkedOf(d)
      .map((cell) => {
        const { type, data } = dataOf(cell);
        return type.slowsExport?.(data);
      })
      .find(Boolean) ?? null,
  async prepare(d): Promise<Prepared> {
    const cells = await Promise.all(
      linkedOf(d).map(async (cell) => {
        const { type, data } = dataOf(cell);
        return { prepared: type.prepare ? await type.prepare(data, cell.theme) : null };
      }),
    );
    return { cells };
  },
  draw(fc, d, prepared, t) {
    const { ctx, w, h } = fc;
    const gap = d.gapColor ?? GRID_GAP_COLOR;
    const ink = luminance(gap) < 0.4 ? '#f5f3ef' : '#1f1e1c';
    ctx.fillStyle = gap;
    ctx.fillRect(0, 0, w, h);
    if (fc.named) {
      ctx.fillStyle = ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = fc.type.body(600, BRAND_SIZE);
      ctx.fillText(ellipsize(ctx, fc.brand, (w - 144) * 0.8), 72, 104);
    }
    const linked = linkedOf(d);
    if (!linked.length) {
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = fc.type.body(500, 44);
      ctx.fillText('No cards linked', w / 2, h / 2);
      return;
    }
    const cells = (prepared as Prepared | null)?.cells ?? [];
    gridBoxes(linked.length, w, h, fc.named ? NAMED_HEAD : MARGIN).forEach((box, i) => {
      const cell = linked[i];
      const held = cells[i] ?? { prepared: null };
      const { type, data } = dataOf(cell);
      const at = Math.min(Math.max(t, 0), type.duration(data));
      const moving = animationsIn(held.prepared);
      // a cell that has come in is kept as it is: only an animated picture draws it again
      const key = `${box.w}x${box.h}|${at}|${moving.map((a) => a.indexAt(fc.clock ?? at))}`;
      const face = (held.face ??= document.createElement('canvas'));
      if (held.key !== key) {
        drawCell(fc, cell, held.prepared, box.w, box.h, at, face);
        held.key = key;
      }
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, RADIUS);
      ctx.clip();
      ctx.drawImage(face, box.x, box.y);
      ctx.restore();
    });
  },
};
