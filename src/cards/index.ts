import type { CardSpec, Caption, DeckSpec, TimelineSpec } from '../engine/types';
import { BLOCKS, BLOCK_ORDER, type BlockKind } from './blocks';
import { collectible } from './collectible';
import { composeType } from './compose';
import { cover } from './cover';
import { fullImage } from './full-image';
import { grid } from './grid';
import { poster } from './poster';
import { shapeOf, type CardType, type Field } from './types';

/** The templates: a name, the blocks it starts with and the example text it starts with. */
const TEMPLATES: { id: string; label: string; blocks: BlockKind[]; defaults: Record<string, unknown> }[] = [
  // header and footer only, for a card put together block by block
  { id: 'blank', label: 'Blank', blocks: [], defaults: {} },
  { id: 'statement', label: 'Statement', blocks: ['title', 'text'], defaults: { title: 'Less setup, more shipping', body: 'We cut setup to a single step.' } },
  {
    id: 'chips',
    label: 'Chips',
    blocks: ['title', 'chips'],
    defaults: { title: 'The stack' },
  },
  { id: 'device-mock', label: 'Device mock', blocks: ['title', 'stat', 'device'], defaults: { title: 'The product' } },
  { id: 'checklist', label: 'Checklist', blocks: ['title', 'checklist'], defaults: { title: 'Launch checklist' } },
  { id: 'before-after', label: 'Before & after', blocks: ['title', 'compare'], defaults: { title: 'The redesign' } },
  { id: 'stat', label: 'Stat', blocks: ['title', 'stat'], defaults: { title: 'The result', stat: { value: 3, suffix: 'x', label: 'faster to publish' } } },
  { id: 'image', label: 'Image', blocks: ['title', 'image'], defaults: { title: 'The screen' } },
  { id: 'badge', label: 'Badge (peel)', blocks: ['title', 'badge'], defaults: { title: 'One in sixteen' } },
  { id: 'chart', label: 'Chart', blocks: ['title', 'chart'], defaults: { title: 'Weekly shipping is the norm' } },
  { id: 'board', label: 'Split-flap board', blocks: ['title', 'board'], defaults: { title: 'Departures' } },
];

/** The blocks a template starts with; the cover and the full image are fixed layouts and have none. */
export const templateBlocks = (id: string): BlockKind[] | undefined => TEMPLATES.find((t) => t.id === id)?.blocks.slice();

const blockDefaults = (blocks: BlockKind[]): Record<string, unknown> =>
  Object.assign({ kicker: '', line: '' }, ...blocks.map((k) => structuredClone(BLOCKS[k].defaults)));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CARD_TYPES: Record<string, CardType<any>> = Object.fromEntries(
  [
    ...TEMPLATES.map((t) => composeType(t.id, t.label, t.blocks, { ...blockDefaults(t.blocks), ...t.defaults })),
    fullImage,
    cover,
    collectible,
    grid,
    poster,
  ].map((t) => [t.id, t]),
);

export function getCardType(id: string): CardType<Record<string, unknown>> {
  const t = CARD_TYPES[id];
  if (!t) throw new Error(`Unknown card type "${id}". Known: ${Object.keys(CARD_TYPES).join(', ')}`);
  return t;
}

export const sameBlocks = (a: BlockKind[] | undefined, b: BlockKind[] | undefined): boolean => (a ?? []).join() === (b ?? []).join();

const composed = new Map<string, CardType<Record<string, unknown>>>();

/**
 * What draws a card and describes its fields: its template as long as it has the template's blocks,
 * else a type put together from the blocks it has.
 */
export function rendererFor(card: { type: string; blocks?: BlockKind[] }): CardType<Record<string, unknown>> {
  const template = getCardType(card.type);
  const own = templateBlocks(card.type);
  if (!card.blocks || !own || sameBlocks(card.blocks, own)) return template;
  const key = `${card.type}:${card.blocks.join()}`;
  let type = composed.get(key);
  if (!type) {
    const defaults = { ...blockDefaults(card.blocks), ...(template.defaults as Record<string, unknown>) };
    type = composeType(card.type, template.label, card.blocks, defaults);
    composed.set(key, type);
  }
  return type;
}

/** The blocks a card has, by name, for the cards whose blocks were changed. */
export function cardTypeName(card: { type: string; blocks?: BlockKind[] }): string {
  const own = templateBlocks(card.type);
  if (!card.blocks || !own || sameBlocks(card.blocks, own)) return getCardType(card.type).label;
  if (!card.blocks.length) return 'Blank';
  return card.blocks.map((k) => BLOCKS[k].label).join(' + ');
}

/** The fields of every block, once each: what a card's data may hold besides its current fields. */
export const ALL_BLOCK_FIELDS: Field[] = BLOCK_ORDER.flatMap((k) => BLOCKS[k].fields);

/** The card's data with the type's defaults filled in. */
export function resolveData(card: CardSpec): Record<string, unknown> {
  return { ...(rendererFor(card).defaults as Record<string, unknown>), ...card.data };
}

/** What makes the video frames of one of these cards slow to draw, by name; null when nothing does. */
export const slowsExport = (cards: CardSpec[]): string | null => cards.map((c) => rendererFor(c).slowsExport?.(resolveData(c))).find(Boolean) ?? null;

export function cardDuration(card: CardSpec): number {
  return rendererFor(card).duration(resolveData(card));
}

export function cardCaption(card: CardSpec): Caption {
  return card.caption ?? rendererFor(card).caption(resolveData(card));
}

/** Everything the timeline needs, with durations and captions resolved from the card types. */
export function resolveTimelineSpec(spec: DeckSpec): TimelineSpec {
  return {
    header: spec.header,
    intro: spec.intro,
    outro: spec.outro,
    loop: spec.loop,
    cards: spec.cards.map((c) => {
      // a card with a shape of its own that is taller than wide takes the middle of a wide video
      const shape = spec.format === '16:9' ? shapeOf(rendererFor(c), resolveData(c)) : undefined;
      return {
        transition: c.transition,
        hold: c.hold,
        duration: cardDuration(c),
        caption: cardCaption(c),
        middle: !!shape && shape.w < shape.h,
      };
    }),
  };
}
