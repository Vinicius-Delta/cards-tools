import type { Format } from './types';

export const FOV = 20;
/** Corner radius of a card, in world units. */
export const CARD_RADIUS = 0.2;

/** Card size in world units and how much of the frame the resting card may fill, per format. */
export const CARD_SHAPES: Record<Format, { w: number; h: number; fillW: number; fillH: number; stageNX: number; stageNY: number }> = {
  '9:16': { w: 3, h: 4, fillW: 0.74, fillH: 0.56, stageNX: 0.5, stageNY: 0.46 },
  // the post format: a card of its own shape, which is also the shape of its picture
  '4:5': { w: 3.2, h: 4, fillW: 0.74, fillH: 0.56, stageNX: 0.5, stageNY: 0.46 },
  // wide videos get wide cards, set to the right: the header and captions take the column on the left
  '16:9': { w: 6, h: 4, fillW: 0.8, fillH: 0.84, stageNX: 0.625, stageNY: 0.5 },
};

/**
 * Height of the shadow-catcher plane. Stacked cards step 0.12 back each, so it has to sit below the
 * deepest card of big decks; it stays at -2.4 up to 15 cards.
 */
export const groundZ = (cards: number): number => Math.min(-2.4, -0.5 - 0.12 * cards);

export interface Layout {
  aspect: number;
  cardW: number;
  cardH: number;
  camZ: number;
  /** Visible world size at z = 0. */
  visW: number;
  visH: number;
  /** Frame-normalised (0..1, origin top-left) to world coordinates at z = 0. */
  norm(nx: number, ny: number): { x: number; y: number };
  /** Where the resting card's center is. */
  stageX: number;
  stageY: number;
}

/** A wide video with no captions: the column beside the card has nothing to say, so the card takes the middle. */
const WIDE_ALONE = { ...CARD_SHAPES['16:9'], fillH: 0.83, stageNX: 0.5, stageNY: 0.535 };

export function computeLayout(aspect: number, format: Format = aspect > 1 ? '16:9' : '9:16', captions = true): Layout {
  const shape = format === '16:9' && !captions ? WIDE_ALONE : CARD_SHAPES[format];
  const tanHalf = Math.tan((FOV * Math.PI) / 180 / 2);
  const dForH = shape.h / shape.fillH / (2 * tanHalf);
  const dForW = shape.w / shape.fillW / (2 * tanHalf * aspect);
  const camZ = Math.max(dForH, dForW);
  const visH = 2 * camZ * tanHalf;
  const visW = visH * aspect;
  const norm = (nx: number, ny: number) => ({ x: (nx - 0.5) * visW, y: (0.5 - ny) * visH });
  return { aspect, cardW: shape.w, cardH: shape.h, camZ, visW, visH, norm, stageX: norm(shape.stageNX, 0.5).x, stageY: norm(0.5, shape.stageNY).y };
}
