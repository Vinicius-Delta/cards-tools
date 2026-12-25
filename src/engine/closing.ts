/** The closing's looks: what each needs, and how long it takes to be all there. */
import type { Closing, DeckSpec } from './types';

/** "Contact": how long the last card takes to turn away, and the contact card as long to turn in. */
export const TURN = 0.45;
/** "Recap": when the first point comes in after the last card starts to leave, the gap between points, and how long each takes. */
export const POINT_AT = 0.45;
export const POINT_STEP = 0.4;
export const POINT_IN = 0.45;

/** The closing as it is shown: a "Recap" with fewer than two points is the grid. What is saved stays. */
export function shownClosing({ outro }: DeckSpec): Closing {
  return outro.template === 'recap' && (outro.points?.length ?? 0) < 2 ? { ...outro, template: 'grid' } : outro;
}
