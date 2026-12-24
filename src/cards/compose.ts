/**
 * A card built from blocks: where each one goes, in both formats.
 *
 * Portrait: small blocks flow down the card; the large one (image, device, badge, board) takes the
 * rest. Landscape: the large block gets a column on the right, except the board, which needs the
 * full width under the headline.
 *
 * A card with a single block that shows something has it in the middle of the height, text still
 * on the left; a picture has nothing to line up with and is centred across too.
 */
import { badgeSticker, badgeStickerRect } from './blocks/badge';
import { BLOCKS, isLarge } from './blocks';
import { title, titleSize } from './blocks/title';
import type { BlockKind, Box, Column, Flow, LargeBlock, SmallBlock } from './blocks/types';
import { PAD, drawBase } from './kit';
import type { CardType, Cuts, FaceContext, Field, StickerSpec } from './types';

export type Data = Record<string, any>;
type Prepared = Partial<Record<BlockKind, unknown>>;

/** Frames of a block's later reveals are irrelevant to its size: it is measured fully revealed. */
const LANDED = 10;
/** Smallest height a large block is squeezed into. */
const LARGE_MIN = 240;
/** What a long headline keeps clear above the block under it. */
const ABOVE_GAP = 48;

let scratch: CanvasRenderingContext2D | null = null;
/** A context that only measures: same fonts and text metrics, nothing shown. */
function measuring(fc: FaceContext): FaceContext {
  scratch ??= document.createElement('canvas').getContext('2d')!;
  scratch.reset();
  return { ...fc, ctx: scratch };
}

/** The headline as this card draws it. */
function smallBlock(kind: BlockKind, blocks: BlockKind[], split: boolean, landscape: boolean): SmallBlock {
  if (kind !== 'title') return BLOCKS[kind] as SmallBlock;
  const lines = split ? 3 : landscape || blocks.includes('board') ? 2 : undefined;
  return title(titleSize(blocks, split), lines);
}

/** Where the next large block may start: right under the headline's letters, or clear of other text. */
const clearOf = (flow: Flow): number => (flow.after === 'title' ? Math.max(flow.y - 90, (flow.baseline ?? 0) + 22) : flow.y + 40);

interface Placed {
  /** The large block's area, if the card has one. */
  box: Box | null;
  large: LargeBlock | null;
  split: boolean;
}

/** Whether a block has anything to put on the card. */
function shows(k: BlockKind, d: Data): boolean {
  if (k === 'title') return !!String(d.title ?? '').trim();
  if (k === 'text') return !!String(d.body ?? '').trim();
  if (k === 'checklist') return !!d.checks?.length;
  if (k === 'chips') return !!(d.chips?.length || d.slots?.length);
  return true;
}

/** The one block of the card that shows something, if just one does. */
function loneBlock(d: Data, blocks: BlockKind[]): BlockKind | null {
  const visible = blocks.filter((k) => shows(k, d));
  return visible.length === 1 ? visible[0] : null;
}

/** How far a lone block moves from where the flow puts it. */
interface Shift {
  x: number;
  y: number;
}

/** Size of the picture a lone block is measured on, against the card's. */
const COARSE = 0.25;
/** What the header and the footer leave free: the lone block sits in the middle of it. */
const FREE_TOP = 140;
const FREE_FOOT = 130;

let ink: CanvasRenderingContext2D | null = null;
const shifts = new Map<string, Shift>();
// words measured before their font arrived are measured again
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => shifts.clear());

/** The move that centres what the lone block draws, found on a small picture of it at rest. */
function centre(fc: FaceContext, d: Data, blocks: BlockKind[], prepared: Prepared): Shift | undefined {
  const lone = loneBlock(d, blocks);
  // a number on its own places itself in the middle already
  if (!lone || lone === 'stat') return undefined;
  const block = BLOCKS[lone];
  const picture = prepared[lone] as { before?: { width: number; height: number } | null; after?: { width: number; height: number } | null } | null | undefined;
  const shape = picture?.before ?? picture?.after;
  const key = JSON.stringify([blocks, fc.w, fc.h, fc.type.title(700, 10), fc.type.body(400, 10), fc.type.k, block.fields.map((f) => d[f.key]), shape && [shape.width, shape.height]]);
  const known = shifts.get(key);
  if (known) return known;

  const w = Math.round(fc.w * COARSE);
  const h = Math.round(fc.h * COARSE);
  ink ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  ink.canvas.width = w;
  ink.canvas.height = h;
  ink.scale(COARSE, COARSE);
  ink.textBaseline = 'alphabetic';
  ink.textAlign = 'left';
  const small: FaceContext = { ...fc, ctx: ink, report: undefined, onPicture: undefined, split: undefined };
  // across, only a picture moves: its area goes to the middle (16:9 keeps it in a column)
  let across = 0;
  if (block.large) {
    const box = flowBlocks(measuring(fc), d, LANDED, blocks).box!;
    across = Math.round(fc.w / 2 - (box.x + box.w / 2));
    block.draw(small, d, prepared[lone], LANDED, box);
  } else flowBlocks(small, d, LANDED, blocks);

  const px = ink.getImageData(0, 0, w, h).data;
  let top = h;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // soft shadows do not count
      if (px[(y * w + x) * 4 + 3] <= 80) continue;
      top = Math.min(top, y);
      bottom = y;
      break;
    }
  }
  if (bottom < 0) return undefined;
  const shift = { x: across, y: Math.round((FREE_TOP + fc.h - FREE_FOOT) / 2 - (top + bottom + 1) / 2 / COARSE) };
  if (shifts.size > 200) shifts.clear();
  shifts.set(key, shift);
  return shift;
}

/** Runs the layout: draws the small blocks on `fc` and returns where the large one goes. */
function flowBlocks(fc: FaceContext, d: Data, t: number, blocks: BlockKind[], shift?: Shift): Placed {
  const landscape = fc.w > fc.h;
  const largeKind = blocks.find(isLarge) ?? null;
  const large = largeKind ? (BLOCKS[largeKind] as LargeBlock) : null;
  const split = landscape && !!large && largeKind !== 'board';
  const about = {
    split,
    alone: blocks.length === 1 || loneBlock(d, blocks) === 'stat',
    blocks: blocks.length,
    large: !!large,
  };
  const column: Column = split
    ? { x: PAD, w: Math.round(fc.w * 0.5 - PAD * 1.5), bottom: fc.h - 120, ...about }
    : { x: PAD, w: fc.w - PAD * 2, bottom: fc.h - 150, ...about };
  // large block in the column: what is above it may not take the whole card
  const reserve = Math.round(fc.h * (landscape ? 0.55 : 0.62));

  /** Height of the small blocks `list`, stacked after a block of kind `after`. */
  const heightOf = (list: BlockKind[], after: BlockKind): number => {
    const m = measuring(fc);
    // measured well down the card: a block that will not start above some line is not counted from 0
    let flow: Flow = { y: fc.h, after };
    for (const k of list) {
      const y = smallBlock(k, blocks, split, landscape).draw(m, d, LANDED, flow, { ...column, bottom: fc.h * 4, grow: !large || split });
      if (y !== flow.y) flow = { y, after: k };
    }
    return flow.y - fc.h;
  };

  let flow: Flow = { y: 0, after: null };
  let box: Box | null = null;
  const inColumn = split ? blocks.filter((k) => !isLarge(k)) : blocks;
  inColumn.forEach((kind, i) => {
    const rest = inColumn.slice(i + 1).filter((k) => !isLarge(k));
    if (large && kind === largeKind) {
      const preferred = large.top(d, landscape);
      if (!rest.length) {
        const top = Math.max(preferred, flow.after === null ? 0 : clearOf(flow));
        const bleed = kind === 'device';
        const h = Math.max(LARGE_MIN, (bleed ? fc.h : fc.h - 150) - top);
        box = { x: PAD, y: top, w: fc.w - PAD * 2, h, bleed };
      } else {
        const top = flow.after === null ? 170 : clearOf(flow);
        const h = Math.max(LARGE_MIN, column.bottom - heightOf(rest, kind) - top - 40);
        box = { x: PAD, y: top, w: fc.w - PAD * 2, h, bleed: false };
      }
      flow = { y: box.y + box.h, after: kind };
      return;
    }
    // leave room for what follows: a large block, or the other text
    let bottom = column.bottom;
    if (!split && large && inColumn.indexOf(largeKind!) > i) bottom = reserve;
    else if (rest.length) bottom = Math.max(fc.h * 0.5, column.bottom - heightOf(rest, kind));
    const room = kind === 'title' && rest.length ? column.bottom - heightOf(rest, kind) : bottom;
    // A long headline takes the free space over a large block, which keeps its size. A chart stacked
    // under it has none to give; beside it (16:9), the whole column is the headline's.
    const before = !!large && !split && inColumn.indexOf(largeKind!) > i;
    const grow = !large || split || (before && largeKind !== 'chart');
    // one that can sit lower at the same size lets the headline take that room too
    const sinks = before && !rest.length ? (large!.lowest?.(d, fc) ?? 0) : 0;
    const above = before ? Math.max(large!.top(d, landscape), sinks) - ABOVE_GAP : undefined;
    let baseline: number | undefined;
    const moved = shift && loneBlock(d, blocks) === kind;
    if (moved) {
      fc.ctx.save();
      fc.ctx.translate(shift.x, shift.y);
    }
    const y = smallBlock(kind, blocks, split, landscape).draw(fc, d, t, flow, { ...column, bottom, room, grow, above, settled: (b) => (baseline = b) });
    if (moved) fc.ctx.restore();
    // a block with nothing to show leaves the flow as it was
    if (y !== flow.y) flow = { y, after: kind, baseline };
  });

  if (split && large) {
    const top = large.top(d, true);
    const bleed = largeKind === 'device';
    const x = Math.round(fc.w * 0.5);
    box = { x, y: top, w: fc.w - x - PAD, h: (bleed ? fc.h : fc.h - 150) - top, bleed };
  }
  if (box && largeKind && loneBlock(d, blocks) === largeKind) {
    // a device alone stops running off the card: all of it is in sight
    if (largeKind === 'device') box = { ...box, y: FREE_TOP, h: fc.h - FREE_TOP - FREE_FOOT, bleed: false, fit: true };
    if (shift) box = { ...box, x: box.x + shift.x, y: box.y + shift.y };
  }
  return { box, large, split };
}

/** Which of this card's texts are too long for it and lose their end. */
export function cutTexts(fc: FaceContext, d: Data, blocks: BlockKind[]): Cuts {
  const report: Cuts = {};
  flowBlocks({ ...measuring(fc), report }, d, LANDED, blocks);
  return report;
}

/** Draws a whole card face made of `blocks`, at local time `t`. */
export function drawBlocks(fc: FaceContext, d: Data, prepared: Prepared, t: number, blocks: BlockKind[]): void {
  const { ctx } = fc;
  // a device that runs off the bottom edge leaves no room for the footer
  const plan = flowBlocks(measuring(fc), d, LANDED, blocks);
  const shift = centre(fc, d, blocks, prepared);
  drawBase(fc, { footer: !(plan.large?.kind === 'device' && plan.box?.bleed) });
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const { box, large } = flowBlocks(fc, d, t, blocks, shift);
  if (large && box) large.draw(fc, d, prepared[large.kind], t, box);
}

const captionFields: Field[] = [
  { key: 'kicker', label: 'Caption kicker', kind: 'text' },
  { key: 'line', label: 'Caption line', kind: 'text' },
];

/** The card type that a list of blocks makes. */
export function composeType(id: string, label: string, blocks: BlockKind[], defaults: Data): CardType<Data> {
  const sticker: StickerSpec<Data> | undefined = blocks.includes('badge')
    ? {
        ...badgeSticker,
        rect: (d, fc) => badgeStickerRect(flowBlocks(measuring(fc!), d, LANDED, blocks, centre(fc!, d, blocks, {})).box!),
      }
    : undefined;
  return {
    id,
    label,
    fields: [...blocks.flatMap((k) => BLOCKS[k].fields), ...captionFields],
    defaults,
    // The blocks animate together, but each has something to be read: the card stays for the sum of
    // their times, and rests once the slowest is done.
    duration: (d) => Math.max(0.6, blocks.reduce((sum, k) => sum + BLOCKS[k].duration(d), 0)),
    async prepare(d, theme) {
      const out: Prepared = {};
      await Promise.all(blocks.map(async (k) => (out[k] = await BLOCKS[k].prepare?.(d, { theme }))));
      return out;
    },
    draw: (fc, d, prepared, t) => drawBlocks(fc, d, (prepared ?? {}) as Prepared, t, blocks),
    caption: (d) => ({ kicker: d.kicker, line: d.line }),
    sticker,
  };
}

