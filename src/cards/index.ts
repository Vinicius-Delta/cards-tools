import type { CardSpec, Caption, DeckSpec, TimelineSpec } from '../engine/types';
import { badge } from './badge';
import { board } from './board';
import { chips } from './chips';
import { cover } from './cover';
import { deviceMock } from './device-mock';
import { statement } from './statement';
import type { CardType } from './types';

/** Every card type the deck can use. To add one: write a module, add it here. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CARD_TYPES: Record<string, CardType<any>> = Object.fromEntries(
  [statement, chips, deviceMock, badge, board, cover].map((t) => [t.id, t]),
);

export function getCardType(id: string): CardType<Record<string, unknown>> {
  const t = CARD_TYPES[id];
  if (!t) throw new Error(`Unknown card type "${id}". Known: ${Object.keys(CARD_TYPES).join(', ')}`);
  return t;
}

/** The card's data with the type's defaults filled in. */
export function resolveData(card: CardSpec): Record<string, unknown> {
  return { ...getCardType(card.type).defaults, ...card.data };
}

export function cardDuration(card: CardSpec): number {
  return getCardType(card.type).duration(resolveData(card));
}

export function cardCaption(card: CardSpec): Caption {
  return card.caption ?? getCardType(card.type).caption(resolveData(card));
}

/** Everything the timeline needs, with durations and captions resolved from the card types. */
export function resolveTimelineSpec(spec: DeckSpec): TimelineSpec {
  return {
    header: spec.header,
    intro: spec.intro,
    outro: spec.outro,
    cards: spec.cards.map((c) => ({
      transition: c.transition,
      hold: c.hold,
      duration: cardDuration(c),
      caption: cardCaption(c),
    })),
  };
}
