/** Which look an opening really has: some need pictures or cards the project may not have yet. */
import type { CardSpec, DeckSpec, Opening } from './types';

/** How many cards a "Mosaic" opening shows. */
export const MOSAIC = 4;

/** "Before / after": how long the before rests, and how long the sweep to the after takes. */
export const COMPARE_REST = 1.4;
export const COMPARE_SWEEP = 1.4;
/** With the rest on the after, the whole opening. */
export const COMPARE_LENGTH = 4.5;

const isPicture = (v: unknown): boolean =>
  typeof v === 'string' ? /^(blob:|media:|asset:|data:image)/.test(v) : !!v && typeof v === 'object' && Object.values(v).some(isPicture);

/** The cards of a "Mosaic" opening, by index: those with pictures first, each group in deck order. */
export function mosaicPick(cards: CardSpec[]): number[] {
  const at = cards.map((_, i) => i);
  return [...at.filter((i) => isPicture(cards[i].data)), ...at.filter((i) => !isPicture(cards[i].data))].slice(0, MOSAIC);
}

/**
 * The opening as it is shown. "Before / after" with one picture is a "Full picture" of it, and with
 * none a "Big title"; "Mosaic" with fewer than four cards is the stack. What is saved stays.
 */
export function shownOpening({ intro, cards }: DeckSpec): Opening {
  if (intro.template === 'compare' && !(intro.before && intro.after)) {
    const only = intro.before || intro.after;
    return { ...intro, template: only ? 'picture' : 'big', image: only };
  }
  if (intro.template === 'mosaic' && cards.length < MOSAIC) return { ...intro, template: 'stack' };
  return intro;
}
