import type { FaceContext, Field } from '../types';

export type BlockKind = 'title' | 'text' | 'stat' | 'chips' | 'icongrid' | 'checklist' | 'image' | 'compare' | 'device' | 'badge' | 'board' | 'chart';

/** Where a small block starts: the bottom of what is above it, and what that was. */
export interface Flow {
  y: number;
  after: BlockKind | null;
  /** After a headline: the baseline of its last line. */
  baseline?: number;
}

/** The column a small block flows in. */
export interface Column {
  x: number;
  w: number;
  /** Lowest point the block may use. */
  bottom: number;
  /** For a headline that would be cut: how far down it may go without squeezing what follows. */
  room?: number;
  /** A headline that would be cut may take more lines. */
  grow?: boolean;
  /** With a large block below: the lowest the headline's last line may sit and leave it its size. */
  above?: number;
  /** A headline reports the baseline of its last line. */
  settled?: (baseline: number) => void;
  /** Only the block's height is wanted, to leave room for it: one that can shrink answers with less than its most. */
  measure?: boolean;
  /** No block comes after this one. */
  last?: boolean;
  /** Two columns (16:9 with a large block beside the text). */
  split: boolean;
  /** Nothing else on the card shows anything. */
  alone?: boolean;
  /** How many blocks the card holds, and whether one of them is a large one. */
  blocks?: number;
  large?: boolean;
}

/** The area a large block draws in. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Nothing follows: a device may run off the bottom edge of the card. */
  bleed: boolean;
  /** A device alone on the card: all of it is inside the area. */
  fit?: boolean;
}

interface Common {
  kind: BlockKind;
  label: string;
  fields: Field[];
  /** Example content for a block that was just added. */
  defaults: Record<string, unknown>;
  /** Seconds the block's reveal takes. */
  duration(data: any): number;
  prepare?(data: any, fc: Pick<FaceContext, 'theme'>): Promise<unknown>;
}

export interface SmallBlock extends Common {
  large: false;
  /** Draws the block and returns the y where the next one starts. */
  draw(fc: FaceContext, data: any, t: number, flow: Flow, col: Column): number;
}

export interface LargeBlock extends Common {
  large: true;
  /** Where the block likes to start when it is below the text (portrait and full-width layouts). `below`: on a wide card, under the headline rather than beside it. */
  top(data: any, landscape: boolean, below?: boolean): number;
  /** How far down it may be pushed and still be drawn at the same size; `top` when absent. */
  lowest?(data: any, card: { w: number; h: number }): number;
  draw(fc: FaceContext, data: any, prepared: unknown, t: number, box: Box): void;
}

export type Block = SmallBlock | LargeBlock;
