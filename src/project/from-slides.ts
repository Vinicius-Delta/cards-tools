/**
 * Slides of a PowerPoint file, or pages of a PDF, to cards. A slide becomes an editable card (its
 * words and its picture, in the app's own blocks) or a picture of the whole slide; charts, tables
 * and diagrams start as pictures, as a card cannot hold them. Nothing is rewritten. Reading the file
 * and drawing its slides happens elsewhere (src/slides, src/pdf); this only makes cards of what was
 * read. A PDF page is handled as a slide throughout.
 */
import { BLOCKS, isLarge, MAX_BLOCKS } from '../cards/blocks';
import type { Format } from '../engine/types';
import { draftsOf, type DraftCard, type ListStyle, type Token } from './from-text';
import { uid, type ProjectCard, type SlideSource } from './schema';

export type SlidePart = { kind: 'text'; body: string } | { kind: 'list'; style: ListStyle; items: string[] };

/** What was found on one slide. */
export interface SlideInfo {
  /** Its number in the file, from 1. */
  n: number;
  hidden: boolean;
  title: string;
  parts: SlidePart[];
  /** Pictures big enough to matter, ready for a card. */
  pictures: { name: string; bytes: Uint8Array }[];
  /** Pictures a card cannot use (EMF, TIFF and the like). */
  otherPictures: number;
  chart: boolean;
  table: boolean;
  /** SmartArt, or enough drawn shapes and arrows to be a drawing. */
  diagram: boolean;
  /** Video, sound or an embedded object. */
  embedded: boolean;
  /** A PDF page that is a picture of a page: a scan, with or without text read over it. */
  scan?: boolean;
  /** A PDF page set in two columns. */
  columns?: boolean;
}

export type SlideMode = 'card' | 'picture';

export interface SlidePlan {
  mode: SlideMode;
  /** In the person's words: why it starts as it does. */
  reason: string;
  /** False when there is nothing an editable card could hold. */
  editable: boolean;
}

export function planSlide(s: SlideInfo): SlidePlan {
  const editable = !!(s.title || s.parts.length || s.pictures.length);
  const picture = (reason: string): SlidePlan => ({ mode: 'picture', reason, editable });
  if (s.scan) return picture(s.title || s.parts.length ? 'Looks like a scan' : 'No text to read, like a scan');
  if (s.chart) return picture('Has a chart');
  if (s.table) return picture('Has a table');
  if (s.diagram) return picture('Mostly shapes and arrows');
  if (s.embedded) return picture('Has video or an embedded object');
  if (s.pictures.length > 1) return picture('Has several pictures');
  if (s.otherPictures) return picture('Has a drawing a card cannot use');
  if (!editable) return picture('No text to edit');
  const words = [
    s.parts.some((p) => p.kind === 'text') ? (s.parts.length === 1 && s.parts[0].kind === 'text' && s.parts[0].body.length <= 60 && !s.pictures.length ? 'one line' : 'text') : '',
    s.parts.some((p) => p.kind === 'list') ? 'a list' : '',
    s.pictures.length ? 'a picture' : '',
  ].filter(Boolean);
  if (s.columns) return { mode: 'card', reason: s.pictures.length ? 'Two columns of text and a picture' : 'Two columns of text', editable };
  const all = [...(s.title ? ['title'] : []), ...words];
  const said = all.length < 2 ? (all[0] === 'title' ? 'Only a title' : (all[0] ?? '')) : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
  return { mode: 'card', reason: said.charAt(0).toUpperCase() + said.slice(1), editable };
}

type Draft = Pick<ProjectCard, 'type' | 'blocks' | 'data'>;

/** The editable cards of a slide: one, or more when its words would not fit one. `image`: its picture's asset. */
function editable(s: SlideInfo, format: Format, image: string | undefined): Draft[] {
  const tokens: Token[] = [];
  if (s.title) tokens.push({ kind: 'title', text: s.title });
  for (const p of s.parts) tokens.push(p.kind === 'list' ? { kind: 'list', style: p.style, start: 1, items: p.items } : { kind: 'text', body: p.body });
  const drafts: DraftCard[] = draftsOf(tokens, format);
  if (image) {
    const first = drafts[0];
    if (first && first.blocks.length < MAX_BLOCKS && !first.blocks.some(isLarge)) {
      first.blocks.push('image');
      first.data.image = image;
    } else drafts.push({ type: 'statement', blocks: s.title ? ['title', 'image'] : ['image'], data: { ...(s.title ? { title: s.title } : {}), image } });
  }
  return drafts.map((d) => {
    const blocks = d.blocks.length ? d.blocks : ['title' as const];
    const has = blocks.join();
    // a picture under a headline is the app's "Image" card
    const type = has === 'title,image' || has === 'image' ? 'image' : d.type;
    // blocks the type starts with and this card does not have must not bring their sample words
    const empty = Object.fromEntries(blocks.flatMap((k) => Object.keys(BLOCKS[k].defaults as Record<string, unknown>)).includes('title') ? [['title', '']] : []);
    // the slide's title is also the line under the stage, as for its picture
    return { type, blocks, data: { kicker: '', line: s.title, ...empty, ...d.data } };
  });
}

/** The card that shows a slide as it looks, whole, with its title under the stage. */
const pictured = (s: SlideInfo, picture: string): Draft => ({
  type: 'image',
  blocks: ['title', 'image'],
  data: { kicker: '', line: s.title, title: '', image: picture, imageFrame: { fit: true, zoom: 1, x: 0.5, y: 0.5, of: picture } },
});

/** What an editable card leaves behind, said under the switch to it. */
function leftOut(s: SlideInfo): string | undefined {
  const lost = [s.chart && 'chart', s.table && 'table', s.diagram && 'drawing', s.embedded && 'embedded file', (s.pictures.length > 1 || s.otherPictures > 0) && 'other pictures'].filter(Boolean) as string[];
  if (!lost.length) return undefined;
  const kept = s.parts.length ? 'the text' : s.title ? 'the title only' : 'very little';
  return `Keeps ${kept}. The ${lost.join(' and ')} ${lost.length > 1 || lost[0].endsWith('s') ? 'are' : 'is'} left out.`;
}

export interface SlideChoice {
  slide: SlideInfo;
  mode: SlideMode;
  /** The asset of the slide drawn whole. */
  picture: string;
  /** The asset of its own picture, for the editable card. */
  image?: string;
}

/**
 * The cards of the chosen slides, in order. Each keeps the other way of showing its slide, so that
 * it can be switched later. `position` is where the first goes in the deck: it sets the colors.
 */
export function slideCards(choices: SlideChoice[], o: { file: string; format: Format; palettes: string[]; position: number; kind?: 'pdf' }): ProjectCard[] {
  const out: ProjectCard[] = [];
  const color = (): string => o.palettes[(o.position + out.length) % o.palettes.length];
  for (const c of choices) {
    const s = c.slide;
    const words = planSlide(s).editable ? editable(s, o.format, c.image) : [];
    const from = (mode: SlideMode, other?: Draft, note?: string): SlideSource => ({ file: o.file, n: s.n, mode, title: s.title, ...(o.kind ? { kind: o.kind } : {}), ...(other ? { other } : {}), ...(note ? { note } : {}) });
    if (c.mode === 'picture' || !words.length) {
      // a slide whose words take several cards cannot be switched back and forth as one
      out.push({ id: uid(), ...pictured(s, c.picture), palette: color(), slide: from('picture', words.length === 1 ? words[0] : undefined, words.length === 1 ? leftOut(s) : undefined) });
      continue;
    }
    words.forEach((w) => out.push({ id: uid(), ...w, palette: color(), slide: from('card', words.length === 1 ? pictured(s, c.picture) : undefined) }));
  }
  return out;
}

/** The card shown the other way: its slide's picture instead of the editable card, or back. */
export function switchSlide(card: ProjectCard): void {
  const s = card.slide;
  if (!s?.other) return;
  const now: Draft = { type: card.type, blocks: card.blocks, data: card.data };
  card.type = s.other.type;
  card.blocks = s.other.blocks;
  card.data = s.other.data;
  delete card.caption;
  delete card.carried;
  card.slide = { ...s, mode: s.mode === 'card' ? 'picture' : 'card', other: now };
}
