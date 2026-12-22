export const CARD_W = 3;
export const CARD_H = 4;
export const FOV = 20;

// How much of the frame the resting card fills (matches the reference).
const FILL_W = 0.74;
const FILL_H = 0.56;
/** Vertical center of the stage as a fraction of frame height (header above, caption below). */
export const STAGE_NY = 0.46;

/**
 * Height of the shadow-catcher plane. Stacked cards step 0.12 back each, so it has to sit below the
 * deepest card of big decks; it stays at -2.4 up to 15 cards.
 */
export const groundZ = (cards: number): number => Math.min(-2.4, -0.5 - 0.12 * cards);

export interface Layout {
  aspect: number;
  camZ: number;
  /** Visible world size at z = 0. */
  visW: number;
  visH: number;
  /** Frame-normalised (0..1, origin top-left) to world coordinates at z = 0. */
  norm(nx: number, ny: number): { x: number; y: number };
  stageY: number;
}

export function computeLayout(aspect: number): Layout {
  const tanHalf = Math.tan((FOV * Math.PI) / 180 / 2);
  const dForH = CARD_H / FILL_H / (2 * tanHalf);
  const dForW = CARD_W / FILL_W / (2 * tanHalf * aspect);
  const camZ = Math.max(dForH, dForW);
  const visH = 2 * camZ * tanHalf;
  const visW = visH * aspect;
  const norm = (nx: number, ny: number) => ({ x: (nx - 0.5) * visW, y: (0.5 - ny) * visH });
  return { aspect, camZ, visW, visH, norm, stageY: norm(0.5, STAGE_NY).y };
}
