import { badge } from './badge';
import { board } from './board';
import { chart } from './chart';
import { checklist } from './checklist';
import { chips } from './chips';
import { compare } from './compare';
import { device } from './device';
import { iconGrid } from './icongrid';
import { image } from './image';
import { stat } from './stat';
import { text } from './text';
import { title } from './title';
import type { Block, BlockKind } from './types';

export type { Block, BlockKind } from './types';

/** A card holds at most this many blocks. */
export const MAX_BLOCKS = 3;

/** Every block, in the order the insert list shows them. */
export const BLOCK_ORDER: BlockKind[] = ['title', 'text', 'stat', 'chart', 'chips', 'icongrid', 'checklist', 'image', 'compare', 'device', 'badge', 'board'];

export const BLOCKS: Record<BlockKind, Block> = { title: title(150), text, stat, chart, chips, icongrid: iconGrid, checklist, image, compare, device, badge, board };

/** Chart, image, before and after, device, badge and board each fill the card: only one of them fits. */
export const isLarge = (k: BlockKind): boolean => BLOCKS[k].large;

export function canAddBlock(blocks: BlockKind[], k: BlockKind): boolean {
  return blocks.length < MAX_BLOCKS && !blocks.includes(k) && !(isLarge(k) && blocks.some(isLarge));
}

/** A valid list of blocks from anything: known kinds, no repeats, within the limits. */
export function parseBlocks(v: unknown): BlockKind[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: BlockKind[] = [];
  for (const k of v) if (typeof k === 'string' && Object.hasOwn(BLOCKS, k) && canAddBlock(out, k as BlockKind)) out.push(k as BlockKind);
  // a card with no blocks stays blank; a list of nothing but unknown ones falls back to the template
  return out.length || !v.length ? out : undefined;
}
