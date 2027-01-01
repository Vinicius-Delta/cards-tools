/**
 * A card built from blocks: where each one goes, in both formats.
 *
 * Portrait: small blocks flow down the card; the large one (image, device, badge, board) takes the
 * rest. Landscape: the large block gets a column on the right, except the board, which needs the
 * full width under the headline.
 *
 * A card with a single block that shows something has it in the middle of the height, text still
 * on the left; a picture has nothing to line up with and is centred across too. The landscape card
 * has room to spare around it, so it is also drawn bigger there: laid out on a smaller card and
 * scaled up, as long as none of its words is lost or ends up smaller for it.
 */
import { badgeSticker, badgeStickerRect } from './blocks/badge';
import { BLOCKS, isLarge } from './blocks';
import { arrangement } from './blocks/image';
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
/** The large blocks that are a picture, and how far under a headline they stand at least. */
const PICTURES: BlockKind[] = ['image', 'compare', 'device'];
const PICTURE_GAP = 72;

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
  if (k === 'icongrid') return !!d.icons?.length;
  return true;
}

/** The one block of the card that shows something, if just one does. */
function loneBlock(d: Data, blocks: BlockKind[]): BlockKind | null {
  const visible = blocks.filter((k) => shows(k, d));
  return visible.length === 1 ? visible[0] : null;
}

/**
 * Where a lone block is drawn: on a card of size `card`, whose point (0, 0) lands at (x, y) of the
 * real one, `k` times as big.
 */
interface Placement {
  k: number;
  x: number;
  y: number;
  card: { w: number; h: number };
  /** The area of a large block, on that card. */
  box: Box | null;
}

/** Size of the picture a lone block is measured on, against the card's. */
const COARSE = 0.25;
/** What the header and the footer leave free: the lone block sits in the middle of it. */
const FREE_TOP = 140;
const FREE_FOOT = 130;
/**
 * In the landscape card, how many times as big a lone block may get, and how much of the width it
 * takes then. A device and a before and after are already as tall as the card lets them be.
 */
const ROOMY = { up: 1.4, fill: 0.85 };
const FULL = { up: 2, fill: 1 };
const BIGGER: Partial<Record<BlockKind, { up: number; fill: number }>> = {
  title: ROOMY,
  stat: ROOMY,
  checklist: ROOMY,
  chips: ROOMY,
  icongrid: ROOMY,
  chart: ROOMY,
  badge: ROOMY,
  board: ROOMY,
  text: FULL,
  image: FULL,
};

let ink: CanvasRenderingContext2D | null = null;
const placements = new Map<string, Placement>();
// words measured before their font arrived are measured again
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => placements.clear());

/** The card a placement draws on, reporting where its picture is on the real one. */
function onCard(fc: FaceContext, at: Placement): FaceContext {
  const { k, x, y } = at;
  const { onPicture, onZoom } = fc;
  const real = (b: { x: number; y: number; w: number; h: number }) => ({ x: x + b.x * k, y: y + b.y * k, w: b.w * k, h: b.h * k });
  return { ...fc, ...at.card, onPicture: onPicture && ((b) => onPicture(real(b))), onZoom: onZoom && ((b, src) => onZoom(real(b), src)) };
}

/** The top, bottom and sides of what `draw` puts on a card of size `card` shown `k` times as big. */
function inked(fc: FaceContext, card: Placement['card'], k: number, draw: (small: FaceContext) => void): { left: number; right: number; top: number; bottom: number } | null {
  const scale = COARSE * k;
  const w = Math.round(card.w * scale);
  const h = Math.round(card.h * scale);
  ink ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  ink.canvas.width = w;
  ink.canvas.height = h;
  ink.scale(scale, scale);
  ink.textBaseline = 'alphabetic';
  ink.textAlign = 'left';
  draw({ ...fc, ...card, ctx: ink, report: undefined, onPicture: undefined, onZoom: undefined, split: undefined });
  const px = ink.getImageData(0, 0, w, h).data;
  let left = w;
  let right = -1;
  let top = h;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // soft shadows do not count
      if (px[(y * w + x) * 4 + 3] <= 80) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return bottom < 0 ? null : { left: left / scale, right: (right + 1) / scale, top: top / scale, bottom: (bottom + 1) / scale };
}

/** Where the lone block of this card goes, found on a small picture of it at rest. */
function place(fc: FaceContext, d: Data, blocks: BlockKind[], prepared: Prepared): Placement | undefined {
  const lone = loneBlock(d, blocks);
  if (!lone) return undefined;
  const block = BLOCKS[lone];
  const picture = prepared[lone] as { before?: { width: number; height: number } | null; after?: { width: number; height: number } | null } | null | undefined;
  const shape = picture?.before ?? picture?.after;
  const key = JSON.stringify([blocks, fc.w, fc.h, fc.type.title(700, 10), fc.type.body(400, 10), fc.type.k, block.fields.map((f) => d[f.key]), shape && [shape.width, shape.height]]);
  const known = placements.get(key);
  if (known) return known;

  const bigger = fc.w > fc.h ? BIGGER[lone] : undefined;
  let found = bigger && enlarged(fc, d, blocks, lone, prepared, bigger);
  // a number on its own places itself in the middle already
  if (!found && lone !== 'stat') found = centred(fc, d, blocks, lone, prepared);
  if (!found) return undefined;
  if (placements.size > 200) placements.clear();
  placements.set(key, found);
  return found;
}

/** At its usual size, moved to the middle of the height; a picture, across too. */
function centred(fc: FaceContext, d: Data, blocks: BlockKind[], lone: BlockKind, prepared: Prepared): Placement | undefined {
  const block = BLOCKS[lone];
  const card = { w: fc.w, h: fc.h };
  const box = block.large ? flowBlocks(measuring(fc), d, LANDED, blocks).box : null;
  const at = inked(fc, card, 1, (small) => (block.large ? block.draw(small, d, prepared[lone], LANDED, box!) : void flowBlocks(small, d, LANDED, blocks)));
  if (!at) return undefined;
  // across, only a picture moves: its area goes to the middle (16:9 keeps it in a column)
  const x = box ? Math.round(fc.w / 2 - (box.x + box.w / 2)) : 0;
  return { k: 1, x, y: Math.round((FREE_TOP + fc.h - FREE_FOOT) / 2 - (at.top + at.bottom) / 2), card, box };
}

/** The biggest size, up to the block's own limit, at which it fits with every word as large as before. */
function enlarged(fc: FaceContext, d: Data, blocks: BlockKind[], lone: BlockKind, prepared: Prepared, { up, fill }: { up: number; fill: number }): Placement | undefined {
  const block = BLOCKS[lone];
  const width = (fc.w - PAD * 2) * fill;
  const height = fc.h - FREE_TOP - FREE_FOOT;
  const words = (card: Placement['card']): Cuts => {
    const report: Cuts = {};
    flowBlocks({ ...measuring(fc), ...card, report }, d, LANDED, blocks);
    return report;
  };
  const usual: Cuts = block.large ? {} : words({ w: fc.w, h: fc.h });
  for (let step = Math.round(up * 20); step > 20; step--) {
    const k = step / 20;
    const card = block.large ? { w: Math.round(fc.w / k), h: Math.round(fc.h / k) } : { w: Math.round(width / k) + PAD * 2, h: Math.round(height / k) + 320 };
    const box: Box | null = block.large ? { x: PAD, y: 40, w: Math.round(width / k), h: Math.round(height / k), bleed: false, fit: true } : null;
    if (!box) {
      const now = words(card);
      // nothing lost, no list packed tighter, and no headline or number smaller on the real card
      if (now.title || now.body || now.list || (now.packed ?? 1) < (usual.packed ?? 1) || (now.wrapped ?? 0) > (usual.wrapped ?? 0) || (now.size ?? 0) * k < (usual.size ?? 0)) continue;
    }
    const at = inked(fc, card, k, (small) => (block.large ? block.draw(small, d, prepared[lone], LANDED, box!) : void flowBlocks(small, d, LANDED, blocks)));
    if (!at) return undefined;
    if ((at.right - at.left) * k > width + 8 || (at.bottom - at.top) * k > height + 8) continue;
    // words keep their left edge; a picture and a number sit in the middle
    const middled = !!box || lone === 'stat';
    return {
      k,
      x: Math.round(middled ? fc.w / 2 - ((at.left + at.right) / 2) * k : PAD * (1 - k)),
      y: Math.round((FREE_TOP + fc.h - FREE_FOOT) / 2 - ((at.top + at.bottom) / 2) * k),
      card,
      box,
    };
  }
  return undefined;
}

/** Runs the layout: draws the small blocks on `fc` and returns where the large one goes. */
function flowBlocks(fc: FaceContext, d: Data, t: number, blocks: BlockKind[]): Placed {
  const landscape = fc.w > fc.h;
  const largeKind = blocks.find(isLarge) ?? null;
  const large = largeKind ? (BLOCKS[largeKind] as LargeBlock) : null;
  // two pictures side by side on a wide card may take its whole width, under the headline: as chosen,
  // or for wide ones when the headline is all there is beside them
  const two = landscape && largeKind === 'image' ? arrangement(d, true) : null;
  const under = !!two && two.side && (two.top ?? (!two.tall && blocks.every((k) => k === 'title' || k === 'image' || !shows(k, d))));
  const split = landscape && !!large && largeKind !== 'board' && !under;
  const about = {
    split,
    alone: blocks.length === 1 || loneBlock(d, blocks) === 'stat',
    blocks: blocks.length,
    large: !!large,
  };
  const column: Column = split
    ? { x: PAD, w: Math.round(fc.w * 0.5 - PAD * 1.5), bottom: fc.h - 136, ...about }
    : { x: PAD, w: fc.w - PAD * 2, bottom: fc.h - 150, ...about };
  // large block in the column: what is above it may not take the whole card
  const reserve = Math.round(fc.h * (landscape ? 0.55 : 0.62));

  /** Height of the small blocks `list`, stacked after a block of kind `after`. */
  const heightOf = (list: BlockKind[], after: BlockKind): number => {
    const m = measuring(fc);
    // measured well down the card: a block that will not start above some line is not counted from 0
    let flow: Flow = { y: fc.h, after };
    for (const k of list) {
      const y = smallBlock(k, blocks, split, landscape).draw(m, d, LANDED, flow, { ...column, bottom: fc.h * 4, grow: !large || split, measure: true });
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
      const preferred = large.top(d, landscape, under);
      // a picture keeps the same air under a headline of any number of lines
      const air = PICTURES.includes(kind) && flow.after === 'title' ? (flow.baseline ?? 0) + PICTURE_GAP : 0;
      if (!rest.length) {
        const top = Math.max(preferred, flow.after === null ? 0 : clearOf(flow), air);
        const bleed = kind === 'device';
        const h = Math.max(LARGE_MIN, (bleed ? fc.h : fc.h - 150) - top);
        box = { x: PAD, y: top, w: fc.w - PAD * 2, h, bleed };
      } else {
        const top = flow.after === null ? 170 : Math.max(clearOf(flow), air);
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
    const above = before ? Math.max(large!.top(d, landscape, under), sinks) - ABOVE_GAP : undefined;
    let baseline: number | undefined;
    const y = smallBlock(kind, blocks, split, landscape).draw(fc, d, t, flow, { ...column, bottom, room, grow, above, last: i === inColumn.length - 1, settled: (b) => (baseline = b) });
    // a block with nothing to show leaves the flow as it was
    if (y !== flow.y) flow = { y, after: kind, baseline };
  });

  if (split && large) {
    const top = large.top(d, true);
    const bleed = largeKind === 'device';
    const x = Math.round(fc.w * 0.5);
    box = { x, y: top, w: fc.w - x - PAD, h: (bleed ? fc.h : fc.h - 150) - top, bleed };
  }
  // a device alone stops running off the card: all of it is in sight
  if (box && largeKind === 'device' && loneBlock(d, blocks) === largeKind) box = { ...box, y: FREE_TOP, h: fc.h - FREE_TOP - FREE_FOOT, bleed: false, fit: true };
  return { box, large, split };
}

/** Which of this card's texts are too long for it and lose their end. */
export function cutTexts(fc: FaceContext, d: Data, blocks: BlockKind[]): Cuts {
  const report: Cuts = {};
  flowBlocks({ ...measuring(fc), report }, d, LANDED, blocks);
  return report;
}

/** Draws a whole card face made of `blocks`, at local time `t`. */
export function drawBlocks(given: FaceContext, d: Data, prepared: Prepared, t: number, blocks: BlockKind[]): void {
  const fc: FaceContext = { ...given, assets: prepared };
  const { ctx } = fc;
  // a device that runs off the bottom edge leaves no room for the footer
  const plan = flowBlocks(measuring(fc), d, LANDED, blocks);
  const alone = place(fc, d, blocks, prepared);
  drawBase(fc, { footer: !(plan.large?.kind === 'device' && plan.box?.bleed) });
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  if (alone) {
    const lone = loneBlock(d, blocks)!;
    const block = BLOCKS[lone];
    const card = onCard(fc, alone);
    ctx.save();
    ctx.translate(alone.x, alone.y);
    ctx.scale(alone.k, alone.k);
    if (block.large) block.draw(card, d, prepared[lone], t, alone.box!);
    else flowBlocks(card, d, t, blocks);
    ctx.restore();
    return;
  }
  const { box, large } = flowBlocks(fc, d, t, blocks);
  if (large && box) large.draw(fc, d, prepared[large.kind], t, box);
}

/** Where the badge's sticker goes: over the badge, wherever the layout put it. */
function stickerRect(fc: FaceContext, d: Data, blocks: BlockKind[]): { x: number; y: number; w: number; h: number } {
  const alone = place(fc, d, blocks, {});
  if (!alone?.box) return badgeStickerRect(flowBlocks(measuring(fc), d, LANDED, blocks).box!);
  const r = badgeStickerRect(alone.box);
  const { k, x, y } = alone;
  return { x: Math.round(x + r.x * k), y: Math.round(y + r.y * k), w: Math.round(r.w * k), h: Math.round(r.h * k) };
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
        rect: (d, fc) => stickerRect(fc!, d, blocks),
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

