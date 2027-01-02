/** File names for what is exported: the presentation's title and, for one card, its number and title. */
import { rendererFor, templateBlocks } from '../cards';
import { shownCards, type Project, type ProjectCard } from '../project/schema';
import type { PngNames } from './preview';

/** `text` as part of a file name, on Windows too. */
const part = (text: string, max: number): string =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/^[. ]+|[. ]+$/g, '');

const two = (n: number): string => String(n).padStart(2, '0');

export const deckName = (p: Project): string => part(p.name, 80) || 'Presentation';

/** The whole deck in one file: "Title - 9x16.mp4". */
export const deckFile = (p: Project, ext: string): string => `${deckName(p)} - ${p.format.replace(':', 'x')}.${ext}`;

/** The headline on the card, when it shows one. */
function cardTitle(card: ProjectCard): string {
  const blocks = card.blocks ?? templateBlocks(card.type);
  if (blocks && !blocks.includes('title')) return '';
  const title = card.data.title ?? (rendererFor(card).defaults as Record<string, unknown>).title;
  return typeof title === 'string' ? title : '';
}

/** One part of the deck: "Title (01) - Card title", without the extension. */
export function partName(p: Project, number: number, title: string): string {
  const own = part(title, 60);
  return `${deckName(p)} (${two(number)})${own ? ` - ${own}` : ''}`;
}

export const cardName = (p: Project, card: ProjectCard, number: number): string => partName(p, number, cardTitle(card));

/** The PNG export: opening, each card shown in the video, closing. */
export function pngNames(p: Project): PngNames {
  const cards = shownCards(p);
  return { opening: partName(p, 0, 'Opening'), cards: cards.map((c, i) => cardName(p, c, i + 1)), closing: partName(p, cards.length + 1, 'Closing') };
}

/** How many pictures a 4:5 post of this deck makes: a before and after makes two. */
export function postCount(p: Project, ends = true): number {
  const cards = shownCards(p);
  if (!cards.length) return 0;
  const pairs = cards.filter((c) => (c.blocks ?? templateBlocks(c.type))?.includes('compare')).length;
  const opening = p.intro.hidden ? 0 : p.intro.template === 'compare' && p.intro.before && p.intro.after ? 2 : 1;
  return cards.length + pairs + (ends ? opening + (p.outro.hidden ? 0 : 1) : 0);
}
