/**
 * What an agent may say about a project and how it changes one. Values are checked here so that a
 * mistake comes back in words, not as a default quietly put in its place.
 */
import { CARD_TYPES, cardTypeName, rendererFor, templateBlocks } from '../src/cards';
import { modelOf, OFFERED, TEMPLATES } from '../src/cards/collectible/colors';
import { GRID_MAX, GRID_MIN } from '../src/cards/grid';
import { BLOCK_ORDER, BLOCKS, isLarge, MAX_BLOCKS, parseBlocks, type BlockKind } from '../src/cards/blocks';
import type { Field } from '../src/cards/types';
import { FONT_FAMILIES } from '../src/engine/fonts';
import { type Format, TRANSITIONS, type ClosingTemplate, type OpeningTemplate } from '../src/engine/types';
import { isHex } from '../src/project/color';
import { DECK_TEMPLATES } from '../src/project/deck-templates';
import { isVideoName } from '../src/project/media';
import { applyColors, blankProject, defaultFor, bandOf, linkedCards, newCard, pointWords, usedAssets, type Project, type ProjectCard } from '../src/project/schema';
import { THEME_PRESETS } from '../src/project/theme';
import { Refusal } from './store';

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

type Data = Record<string, unknown>;

export interface CardInput {
  type?: string;
  blocks?: string[];
  data?: Data;
  color?: string;
  caption?: { kicker?: string; line?: string };
  hidden?: boolean;
  /** Seconds to rest after landing; null: automatic. */
  hold?: number | null;
}

const isObj = (v: unknown): v is Data => typeof v === 'object' && v !== null && !Array.isArray(v);
const bad = (message: string): never => {
  throw new Refusal(message);
};

/** `value` as field `f` takes it, or a refusal that says why not. */
function check(f: Field, value: unknown, at: string, images: Set<string>): unknown {
  switch (f.kind) {
    case 'text':
      return typeof value === 'string' ? value.replace(/\r?\n/g, ' ') : bad(`${at} must be text.`);
    case 'multiline':
      return typeof value === 'string' ? value : bad(`${at} must be text.`);
    case 'image':
      // never a path or an address: only a picture the project already holds
      return typeof value === 'string' && (value === '' || images.has(value)) ? value : bad(`${at} takes a picture of this project or "". Use add_image to put a new one there.`);
    case 'color':
      return typeof value === 'string' && (isHex(value) || (value === '' && f.theme)) ? value : bad(`${at} must be a color such as #336699.`);
    case 'check':
      return typeof value === 'boolean' ? value : bad(`${at} must be true or false.`);
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return bad(`${at} must be a number.`);
      if (value !== f.emptyValue && ((f.min !== undefined && value < f.min) || (f.max !== undefined && value > f.max))) {
        return bad(`${at} must be from ${f.min ?? 'any'} to ${f.max ?? 'any'}.`);
      }
      return value;
    }
    case 'select':
      return typeof value === 'string' && f.options.includes(value) ? value : bad(`${at} must be one of: ${f.options.join(', ')}.`);
    case 'group': {
      if (!isObj(value)) return bad(`${at} must be an object with: ${f.fields.map((g) => g.key).join(', ')}.`);
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => {
          const g = f.fields.find((x) => x.key === k) ?? bad(`${at} has no "${k}". It has: ${f.fields.map((x) => x.key).join(', ')}.`);
          return [k, check(g, v, `${at}.${k}`, images)];
        }),
      );
    }
    case 'list': {
      if (!Array.isArray(value)) return bad(`${at} must be a list.`);
      if (f.max !== undefined && value.length > f.max) return bad(`${at} holds at most ${f.max}.`);
      return value.map((v, i) => {
        const item = check(f.item, v, `${at}[${i}]`, images);
        return f.item.kind === 'group' ? { ...(defaultFor(f.item) as Data), ...(item as Data) } : item;
      });
    }
  }
}

/** Writes `given` into the card's data, each value checked against the field it is for. */
function setData(card: ProjectCard, given: Data, images: Set<string>): void {
  const type = rendererFor(card);
  const fields = new Map(type.fields.map((f) => [f.key, f]));
  for (const [key, value] of Object.entries(given)) {
    const f: Field =
      fields.get(key) ??
      (key === 'kicker' || key === 'line'
        ? { key, label: key, kind: 'text' }
        : bad(`A ${cardTypeName(card)} card has no "${key}". It has: ${[...fields.keys()].join(', ')}.`));
    // a kind that is not offered stays on the cards that have it, and is given to no other
    if (card.type === 'collectible' && key === 'model' && value !== card.data.model && !OFFERED.some((m) => m === value)) bad(`model must be one of: ${OFFERED.join(', ')}.`);
    if (card.type === 'collectible' && key === 'border' && value !== 'auto' && modelOf(card.data.model) === 'spell') bad("A spell card's border is not a choice: it is solid black, and layout borderless has none.");
    const next = check(f, value, key, images);
    // a group given in part keeps the rest
    card.data[key] = f.kind === 'group' ? { ...((card.data[key] as Data) ?? (defaultFor(f) as Data)), ...(next as Data) } : next;
    if (key === 'kicker' || key === 'line') delete card.caption;
  }
  // trim times belong to the video they were set on
  if (('videoIn' in given || 'videoOut' in given) && isVideoName(card.data.image)) card.data.videoFor = card.data.image.slice('assets/'.length);
}

const palette = (p: Project, letter: string): string =>
  Object.keys(p.theme.palettes)[LETTERS.indexOf(letter.toUpperCase())] ?? bad(`A card color is one of ${LETTERS.join(', ')}.`);

function blocksFrom(given: string[]): BlockKind[] {
  const out = parseBlocks(given);
  if (!out || out.length !== given.length) {
    return bad(`A card takes at most ${MAX_BLOCKS} different blocks, only one of them large (${BLOCK_ORDER.filter(isLarge).join(', ')}). Blocks: ${BLOCK_ORDER.join(', ')}.`);
  }
  return out;
}

/** A grid card's cards and gap color, as an agent gives them: ids or positions, and a letter. Returns the rest. */
function setGrid(p: Project, card: ProjectCard, given: Data): Data {
  const { cells, gap, ...rest } = given;
  if (cells !== undefined) {
    const refs = Array.isArray(cells) && cells.length <= GRID_MAX && cells.every((c) => typeof c === 'string' || typeof c === 'number') ? (cells as (string | number)[]) : bad(`cells is a list of ${GRID_MIN} to ${GRID_MAX} card ids.`);
    const shown = refs.map((ref) => p.cards[findCard(p, ref)]);
    if (shown.some((c) => c.type === 'grid')) bad('A grid card cannot show another grid card.');
    const ids = [...new Set(shown.map((c) => c.id))];
    if (!ids.length) bad(`cells is a list of ${GRID_MIN} to ${GRID_MAX} card ids.`);
    card.data.cells = ids;
  }
  if (gap !== undefined) card.data.gap = gap === '' || gap === 'auto' ? '' : palette(p, String(gap));
  return rest;
}

/** A poster's two colors, as an agent gives them: letters. Returns the rest. */
function setPoster(p: Project, card: ProjectCard, given: Data): Data {
  const { topColor, bottomColor, ...rest } = given;
  if (topColor !== undefined) card.palette = palette(p, String(topColor));
  if (bottomColor !== undefined) card.data.bottomColor = bottomColor === '' || bottomColor === 'auto' ? '' : palette(p, String(bottomColor));
  return rest;
}

/** Everything of `input` but its type, onto a card. */
function apply(p: Project, card: ProjectCard, input: CardInput, images: Set<string>): void {
  if (input.blocks) {
    if (!templateBlocks(card.type)) bad(`A ${card.type} card has a fixed layout and takes no blocks.`);
    card.blocks = blocksFrom(input.blocks);
    const defaults = rendererFor(card).defaults as Data;
    for (const [k, v] of Object.entries(defaults)) if (!(k in card.data)) card.data[k] = structuredClone(v);
  }
  if (input.color) card.palette = palette(p, input.color);
  if (input.data) setData(card, card.type === 'grid' ? setGrid(p, card, input.data) : card.type === 'poster' ? setPoster(p, card, input.data) : input.data, images);
  if (input.caption) setData(card, { ...input.caption }, images);
  if (input.hidden !== undefined) card.hidden = input.hidden || undefined;
  if (input.hold !== undefined) card.hold = input.hold === null ? undefined : Math.max(0, input.hold);
}

export function makeCard(p: Project, input: CardInput, images: Set<string>): ProjectCard {
  const typeId = input.type ?? (input.blocks ? 'blank' : 'statement');
  if (!CARD_TYPES[typeId]) bad(`There is no card type "${typeId}". Types: ${Object.keys(CARD_TYPES).join(', ')}.`);
  const card = newCard(p, typeId);
  // the sample sentence is for the person picking a template, not for a card an agent writes
  if (typeId === 'statement') card.data.body = '';
  apply(p, card, input, images);
  if (typeId === 'grid' && linkedCards(p, card).length < GRID_MIN) bad(`A grid card needs data.cells: ${GRID_MIN} to ${GRID_MAX} card ids.`);
  return card;
}

/** A card named by its id, or by its place in the list, counted from 1 with hidden cards too. */
export function findCard(p: Project, ref: string | number): number {
  const at = typeof ref === 'number' || /^\d+$/.test(ref) ? Number(ref) - 1 : p.cards.findIndex((c) => c.id === ref);
  return p.cards[at] ? at : bad(`There is no card ${ref}. The project has ${p.cards.length}.`);
}

export function updateCard(p: Project, ref: string | number, input: CardInput, images: Set<string>): string {
  const card = p.cards[findCard(p, ref)];
  if (input.type && input.type !== card.type) bad('A card keeps its type. Change its blocks, or remove it and add another.');
  apply(p, card, input, images);
  return card.id;
}

export interface ProjectInput {
  name?: string;
  format?: Format;
  theme?: string;
  colors?: string[];
  fonts?: { title?: string; body?: string; size?: 'S' | 'M' | 'L' };
  transition?: string;
  header?: { brand?: string; suffix?: string; footer?: string };
  intro?: { kicker?: string; headline?: string; hidden?: boolean; hold?: number; template?: OpeningTemplate; image?: string; before?: string; after?: string; color?: string };
  outro?: { headline?: string; lead?: string; url?: string; hidden?: boolean; hold?: number; template?: ClosingTemplate; name?: string; qr?: boolean; points?: { card: string | number; text?: string }[]; color?: string };
}

/** The color set of an end, from its letter; "auto" is the theme's own look. */
const endPalette = (p: Project, color: string): string | undefined => (color === '' || color.toLowerCase() === 'auto' ? undefined : palette(p, color));

/** The opening: its words and look, and the pictures of the looks that show some. */
function updateOpening(p: Project, input: NonNullable<ProjectInput['intro']>): void {
  const { template, color, ...given } = input;
  const pictures = usedAssets(p);
  if (color !== undefined) p.intro.palette = endPalette(p, color);
  for (const key of ['image', 'before', 'after'] as const) {
    const value = given[key];
    if (value === undefined) continue;
    if (value && !pictures.has(value)) bad(`intro.${key} takes a picture of this project or "". Use add_image on "opening" to put a new one there.`);
    if (key !== 'image' && isVideoName(value)) bad(`intro.${key} takes a picture, not a video.`);
    // a framing belongs to the picture it was made on
    if (key !== 'image' && value !== p.intro[key]) delete p.intro[`${key}Frame`];
  }
  p.intro = { ...p.intro, ...given };
  for (const key of ['image', 'before', 'after'] as const) if (!p.intro[key]) delete p.intro[key];
  // the first look is what a project has when it says nothing
  if (template) p.intro.template = template === 'stack' ? undefined : template;
}

/** The closing: its words and look, and what a "Contact" or a "Recap" shows. */
function updateClosing(p: Project, input: NonNullable<ProjectInput['outro']>): void {
  const { template, qr, points, color, ...given } = input;
  p.outro = { ...p.outro, ...given };
  if (color !== undefined) p.outro.palette = endPalette(p, color);
  if (template) p.outro.template = template === 'grid' ? undefined : template;
  if (qr !== undefined) p.outro.qr = qr ? undefined : false;
  if (points) {
    p.outro.points = points.map((point) => {
      const card = p.cards[findCard(p, point.card)];
      return { card: card.id, text: point.text ?? pointWords(p, card) };
    });
  }
}

export function updateProject(p: Project, input: ProjectInput): void {
  if (input.name !== undefined) p.name = input.name.trim() || p.name;
  if (input.format) p.format = input.format;
  if (input.theme !== undefined) {
    const t = THEME_PRESETS.find((x) => x.name.toLowerCase() === input.theme!.toLowerCase()) ?? bad(`There is no theme "${input.theme}". Themes: ${THEME_PRESETS.map((x) => x.name).join(', ')}.`);
    applyColors(p, t.colors, t.back);
    p.fonts = { ...p.fonts, ...t.fonts };
    delete p.themeId;
  }
  if (input.colors) {
    if (input.colors.length !== 5 || !input.colors.every(isHex)) bad('colors takes five colors such as #336699.');
    applyColors(p, input.colors.map((c) => c.toLowerCase()));
  }
  if (input.fonts) {
    for (const name of [input.fonts.title, input.fonts.body]) {
      if (name !== undefined && !Object.hasOwn(FONT_FAMILIES, name)) bad(`There is no font "${name}". Fonts: ${Object.keys(FONT_FAMILIES).join(', ')}.`);
    }
    p.fonts = { ...p.fonts, ...input.fonts };
  }
  if (input.transition !== undefined) p.transition = TRANSITIONS.find((t) => t === input.transition) ?? bad(`transition is one of: ${TRANSITIONS.join(', ')}.`);
  if (input.header) p.header = { ...p.header, ...input.header };
  if (input.intro) updateOpening(p, input.intro);
  if (input.outro) updateClosing(p, input.outro);
}

/** A new project: blank (no cards yet) or one of the outlines of "New from template". */
export function startProject(name: string, template: string | undefined, format: Format | undefined, fromTemplate: (i: number) => Project): Project {
  let p: Project;
  if (template && template.toLowerCase() !== 'blank') {
    const i = DECK_TEMPLATES.findIndex((t) => t.name.toLowerCase() === template.toLowerCase());
    p = i < 0 ? bad(`There is no template "${template}". Templates: blank, ${DECK_TEMPLATES.map((t) => t.name).join(', ')}.`) : fromTemplate(i);
  } else {
    p = blankProject();
    p.cards = [];
    p.header.brand = name.slice(0, 20);
    p.intro.headline = name;
    p.outro.headline = name;
  }
  p.name = name;
  if (format) p.format = format;
  return p;
}

/** A card as the agent reads it: where it is, what it holds and nothing it does not show. */
export function cardView(p: Project, card: ProjectCard, position: number): Data {
  const type = rendererFor(card);
  const data: Data = {};
  for (const f of type.fields) if (f.key in card.data) data[f.key] = card.data[f.key];
  if (card.caption) Object.assign(data, card.caption);
  if (card.type === 'poster') {
    data.topColor = LETTERS[Object.keys(p.theme.palettes).indexOf(card.palette)];
    data.bottomColor = LETTERS[Object.keys(p.theme.palettes).indexOf(bandOf(p, card))];
  }
  if (card.type === 'grid') {
    data.cells = linkedCards(p, card).map((c) => c.id);
    data.gap = LETTERS[Object.keys(p.theme.palettes).indexOf(String(card.data.gap ?? ''))] ?? '';
  }
  return {
    position,
    id: card.id,
    type: card.type,
    ...(card.blocks ? { blocks: card.blocks } : {}),
    color: LETTERS[Object.keys(p.theme.palettes).indexOf(card.palette)],
    ...(card.hidden ? { hidden: true } : {}),
    ...(card.slide
      ? { [card.slide.kind === 'pdf' ? 'page' : 'slide']: { file: card.slide.file, n: card.slide.n, shown: card.slide.mode === 'card' ? 'editable card' : 'picture of it' } }
      : {}),
    ...(card.hold !== undefined ? { hold: card.hold } : {}),
    data,
  };
}

/** An end as the agent reads it: its color as the letter it is set with, or "auto". */
function endView(p: Project, end: { palette?: string }): Data {
  const { palette: own, ...rest } = end;
  return { ...rest, color: own ? LETTERS[Object.keys(p.theme.palettes).indexOf(own)] : 'auto' };
}

export function projectView(p: Project): Data {
  const preset = p.themeId ? undefined : THEME_PRESETS.find((t) => t.colors.join() === p.theme.colors.join().toLowerCase() && t.back === p.theme.back)?.name;
  return {
    name: p.name,
    format: p.format,
    theme: preset ?? 'custom',
    colors: Object.fromEntries(p.theme.colors.map((c, i) => [LETTERS[i], c])),
    fonts: p.fonts,
    transition: p.transition,
    header: p.header,
    intro: endView(p, p.intro),
    outro: endView(p, p.outro),
    cards: p.cards.map((c, i) => cardView(p, c, i + 1)),
  };
}

/** A field as `describe_cards` lists it. */
function fieldView(f: Field): Data {
  const out: Data = { key: f.key, label: f.label, kind: f.kind };
  if (f.kind === 'select') out.options = f.key === 'model' ? OFFERED : f.options;
  if (f.kind === 'select' && f.swatches === 'card') {
    out.note = `"theme" follows the card's color (A to E). Or a template: ${OFFERED.map((kind) => TEMPLATES[kind].map((t) => t.id).join(', ')).join('; ')}.`;
  }
  if (f.kind === 'number') Object.assign(out, f.min !== undefined ? { min: f.min } : {}, f.max !== undefined ? { max: f.max } : {});
  if (f.kind === 'group') out.fields = f.fields.map(fieldView);
  if (f.kind === 'list') Object.assign(out, { item: fieldView(f.item) }, f.max !== undefined ? { max: f.max } : {});
  if (f.kind === 'image') out.note = f.video ? 'set with add_image, or add_video for a video' : f.withIcon ? 'a picture in place of the icon; set with add_image, field "<list>.<item number>"' : 'set with add_image';
  if (typeof f.hint === 'string') out.hint = f.hint;
  return out;
}

export function describe(): Data {
  return {
    cards: {
      'how': `Give add_cards a type, or blocks (at most ${MAX_BLOCKS}, only one large) to build a card. Every card also takes data.kicker and data.line, the caption under it. Fields left out keep the type's sample text, so set all the ones you want to read well.`,
      templates: Object.keys(CARD_TYPES).map((id) => {
        const blocks = templateBlocks(id);
        if (id === 'grid') {
          return {
            type: id,
            fields: CARD_TYPES[id].fields.map(fieldView),
            note: `Shows ${GRID_MIN} to ${GRID_MAX} other cards side by side and follows their edits. data.cells: their ids in order. data.gap: a letter A to E, or "" for dark. A deleted card leaves the grid. Text gets small with many cards: look with preview_cards.`,
          };
        }
        if (id === 'poster') {
          return {
            type: id,
            fields: CARD_TYPES[id].fields.filter((f) => f.key !== 'bottomColor').map(fieldView),
            note: 'A giant headline (a \\n in data.title breaks the line), a picture standing on a band and one line in the band. data.topColor and data.bottomColor: letters A to E. Add the picture with add_image, field "image": a transparent png reads best; it never covers the headline.',
          };
        }
        return blocks ? { type: id, blocks } : { type: id, fields: CARD_TYPES[id].fields.filter((f) => !(id === 'collectible' && f.key === 'border')).map(fieldView) };
      }),
      blocks: BLOCK_ORDER.map((k) => ({ block: k, large: isLarge(k), fields: BLOCKS[k].fields.filter((f) => !['page', 'pageHead', 'videoFor'].includes(f.key)).map(fieldView) })),
    },
    colors: 'A card color is a letter, A to E, of the theme.',
    themes: THEME_PRESETS.map((t) => t.name),
    fonts: Object.keys(FONT_FAMILIES),
    transitions: TRANSITIONS,
    templates: ['blank', ...DECK_TEMPLATES.map((t) => `${t.name}: ${t.about}`)],
    lengths: 'preview_cards shows whether text fits. As a first guess keep headlines under 60 characters, body text under 180, list items under 30, the header name under 20 (9:16 and 4:5) or 35 (16:9) and the footer under 50.',
  };
}
