import { CARD_REST, CLOSING_HOLD } from '../engine/timeline';
import { ALL_BLOCK_FIELDS, cardCaption, CARD_TYPES, getCardType, rendererFor, templateBlocks } from '../cards';
import { parseBlocks, type BlockKind } from '../cards/blocks';
import { migrateChart } from '../cards/blocks/chart';
import { framingOf, sideFraming, type Framing } from '../cards/framing';
import { GRID_GAP_COLOR, GRID_MAX, GRID_MIN } from '../cards/grid';
import type { Field } from '../cards/types';
import { CLOSING_TEMPLATES, OPENING_TEMPLATES, TRANSITIONS, type CardSpec, type Caption, type DeckSpec, type FaceTheme, type Format, type RecapPoint, type TransitionKind } from '../engine/types';
import { DEFAULT_FONTS, parseFonts, type Fonts } from '../engine/fonts';
import { BACK_PATTERNS, type BackPattern } from '../engine/backs';
import { isHex } from './color';
import { middleColor } from './middle';
import { deriveTheme, THEME_PRESETS } from './theme';

/** What is saved in `project.json`. Card data may reference images as `assets/<file>`. */
export interface ProjectCard {
  /** Stable id for the editor (list keys, selection); not used by the engine. */
  id: string;
  /** The template the card was made from (or a fixed layout: 'cover', 'full-image'). */
  type: string;
  /** What the card holds, in order; absent for the fixed layouts (cover, full image). */
  blocks?: BlockKind[];
  data: Record<string, unknown>;
  /** Key into `theme.palettes`. */
  palette: string;
  /** Overrides the type's default caption (kicker + line under the stage). */
  caption?: Caption;
  hold?: number;
  /** Kept in the project but left out of the video. */
  hidden?: boolean;
  /** Left by a type change: the latest paragraph / list and which types already hold it. */
  carried?: Carried;
  /** Set on a card made from a PowerPoint slide or a PDF page. */
  slide?: SlideSource;
}

/** Where a card came from in a PowerPoint file or a PDF, and the other way of showing that slide. */
export interface SlideSource {
  file: string;
  /** `n` counts the pages of a PDF, not slides. */
  kind?: 'pdf';
  n: number;
  /** An editable card, or a picture of the slide. */
  mode: 'card' | 'picture';
  title: string;
  other?: { type: string; blocks?: BlockKind[]; data: Record<string, unknown> };
  /** What switching to the other way leaves out. */
  note?: string;
}

export interface Carried {
  body?: { value: string; seen: string[] };
  list?: { value: string[]; seen: string[] };
}

export interface ProjectTheme {
  background: string;
  palettes: Record<string, FaceTheme>;
  /** The five main colors; `background` and `palettes` are derived from them. */
  colors: string[];
  /** Pattern on the card backs; comes with the preset and stays when its colors are edited. */
  back: BackPattern;
}

/** Switches the project to five main colors. Cards keep their position in the list of color sets. */
export function applyColors(p: Project, colors: string[], back: BackPattern = p.theme.back): void {
  const before = Object.keys(p.theme.palettes);
  const { background, palettes } = deriveTheme(colors, back);
  const after = Object.keys(palettes);
  const same = (palette: string): string => (palette in palettes ? palette : after[Math.max(0, before.indexOf(palette)) % after.length]);
  for (const c of p.cards) c.palette = same(c.palette);
  for (const end of [p.intro, p.outro]) if (end.palette) end.palette = same(end.palette);
  p.theme = { background, palettes, colors: [...colors], back };
}

/** The picture behind the video, when there is one in place of the first color. */
export interface ProjectWallpaper {
  image: string;
  frame: Framing;
  blur: boolean;
  /** How strong the blur is when on, 1 to 100. */
  amount: number;
}

export const BLUR_AMOUNT = 60;

/** A point of a "Recap": the card it takes its colors and small title from, and its words. */
export interface ProjectPoint {
  card: string;
  text: string;
}

export interface Project {
  /** 2: cards are made of blocks and arrive all in the same way. */
  version: 2;
  /** The automatic rest the cards' own holds were set against (timeline.ts); older files have none. */
  cardRest?: number;
  name: string;
  format: Format;
  theme: ProjectTheme;
  wallpaper?: ProjectWallpaper;
  /** The user's own theme this look was taken from, if it was; the look itself is all above and `fonts`. */
  themeId?: string;
  fonts: Fonts;
  /** How the cards arrive. The first one always flips in from the opening. */
  transition: TransitionKind;
  header: DeckSpec['header'];
  /** `palette`: the color set of the opening's own, by name, as a card has one; the theme's look when absent. */
  intro: Omit<DeckSpec['intro'], 'color'> & { palette?: string };
  /** A "Recap"'s points name the cards they come from. */
  outro: Omit<DeckSpec['outro'], 'points' | 'color'> & { points?: ProjectPoint[]; palette?: string };
  cards: ProjectCard[];
}

export const ASSET_PREFIX = 'assets/';

const { colors: EDITORIAL, back: EDITORIAL_BACK } = THEME_PRESETS[0];

const themeOf = (colors: string[], back: BackPattern): ProjectTheme => {
  const { background, palettes } = deriveTheme(colors, back);
  return { background, palettes, colors: [...colors], back };
};

/** The default theme: warm paper page with the reference deck's card colours. */
export const EDITORIAL_THEME: ProjectTheme = themeOf(EDITORIAL, EDITORIAL_BACK);

/**
 * Five base colors for a project saved with hand-made color sets (there is no editor for those any
 * more): its page color and the next four card colors, or the default theme if it was never changed.
 */
function baseColorsOf(background: unknown, palettes: Record<string, unknown>): string[] {
  const sets = Object.values(palettes).map((p) => (isObj(p) ? p.top : undefined));
  // the first version's default sets
  if (background === '#e7e4df' && sets[1] === '#a9b98c') return EDITORIAL;
  return EDITORIAL.map((def, i) => {
    const c = i === 0 ? background : sets[i];
    return isHex(c) ? c.toLowerCase() : def;
  });
}

let idCounter = 0;
export function uid(): string {
  idCounter += 1;
  return `c${Date.now().toString(36)}${idCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/** An empty value for a field (used when adding a list item or a card). */
export function defaultFor(f: Field): unknown {
  switch (f.kind) {
    case 'text':
    case 'multiline':
    case 'image':
      return '';
    case 'check':
      return f.on ?? false;
    case 'color':
      return '#888888';
    case 'number':
      return f.emptyValue ?? (f.min !== undefined && f.min > 0 ? f.min : 0);
    case 'select':
      return f.options[0] ?? '';
    case 'group':
      return Object.fromEntries(f.fields.map((g) => [g.key, defaultFor(g)]));
    case 'list':
      return [];
  }
}

export function newCard(project: Project, typeId: string): ProjectCard {
  const type = getCardType(typeId);
  const palettes = Object.keys(project.theme.palettes);
  const n = project.cards.length;
  return {
    id: uid(),
    type: typeId,
    blocks: templateBlocks(typeId),
    data: structuredClone(type.defaults) as Record<string, unknown>,
    palette: palettes[n % palettes.length],
  };
}

export function blankProject(): Project {
  const p: Project = {
    version: 2,
    cardRest: CARD_REST,
    name: 'Untitled project',
    transition: 'swipe',
    format: '9:16',
    theme: structuredClone(EDITORIAL_THEME),
    fonts: { ...DEFAULT_FONTS },
    header: { brand: 'my.project', suffix: String(new Date().getFullYear()), footer: 'case study' },
    intro: { kicker: 'Case study', headline: 'My project, in a few cards.' },
    outro: { headline: 'My project, in a few cards.', lead: 'See the whole project', url: 'example.com', hold: CLOSING_HOLD },
    cards: [],
  };
  p.cards.push(
    { ...newCard(p, 'statement'), data: { title: 'A big claim', body: 'One sentence that backs it up.', meta: '', kicker: 'The idea', line: 'Say it in one line.' } },
  );
  p.cards.push({ ...newCard(p, 'cover'), data: { ...(structuredClone(getCardType('cover').defaults) as object), name: 'PROJECT', title: 'The result', tagline: 'What it became.', items: ['Role', 'Stack'], kicker: 'The result', line: 'Try it yourself.' } });
  return p;
}

/** Applies `fn` to every `image` field value in `data` (recursing through groups and lists). */
export function mapImages(fields: Field[], data: Record<string, unknown>, fn: (v: string) => string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data };
  const walk = (f: Field, v: unknown): unknown => {
    if (f.kind === 'image') return typeof v === 'string' && v ? fn(v) : v;
    if (f.kind === 'group' && v && typeof v === 'object') return mapImages(f.fields, v as Record<string, unknown>, fn);
    if (f.kind === 'list' && Array.isArray(v)) return v.map((x) => walk(f.item, x));
    return v;
  };
  for (const f of fields) if (f.key in out) out[f.key] = walk(f, out[f.key]);
  return out;
}

/**
 * Every asset name (`assets/...`) the project's cards refer to, including fields the card's current
 * type does not show: those come back if the type is changed back, so their files must be saved.
 */
export function usedAssets(p: Project): Set<string> {
  const used = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === 'string') {
      if (v.startsWith(ASSET_PREFIX)) used.add(v);
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  for (const c of p.cards) walk([c.data, c.slide?.other?.data]);
  walk([p.intro.image, p.intro.before, p.intro.after]);
  walk(p.wallpaper?.image);
  return used;
}

/** The color in the middle of a cover's gradient, for a card with this color set. */
export function coverAccent(p: Project, palette: string, choice?: unknown): string {
  return middleColor(p.theme.colors, Math.max(0, Object.keys(p.theme.palettes).indexOf(palette)), choice).hex;
}

/** One project card as the engine takes it. */
export function cardSpec(p: Project, c: ProjectCard, urlOf: (asset: string) => string | undefined = () => undefined): CardSpec {
  const type = rendererFor(c);
  const data = mapImages(type.fields, c.data, (v) => (v.startsWith(ASSET_PREFIX) ? (urlOf(v) ?? v) : v));
  if (c.type === 'cover') data.accent = coverAccent(p, c.palette, c.data.middle);
  // a framing is only for the picture it was made on: another file starts over
  // two pictures are laid out by their shapes, which are known by their files
  if (c.data.image2) data.pictureNames = [c.data.image, c.data.image2];
  for (const [key, of] of [['imageFrame', 'image'], ['image2Frame', 'image2'], ['cutoutFrame', 'cutout'], ['frontFrame', 'front']] as const) {
    const frame = c.data[key] as { of?: unknown } | undefined;
    if (frame && frame.of !== c.data[of]) delete data[key];
  }
  for (const side of ['Before', 'After'] as const) {
    const own = sideFraming(c.data, side);
    if (own) data[`compare${side}Frame`] = own;
    else delete data[`compare${side}Frame`];
  }
  delete data.compareFrame;
  if (c.type === 'grid') {
    data.linked = linkedCards(p, c).map((linked) => {
      const { type: kind, blocks, data: held, theme } = cardSpec(p, linked, urlOf);
      return { type: kind, blocks, data: held, theme };
    });
    data.gapColor = p.theme.palettes[String(c.data.gap ?? '')]?.top ?? GRID_GAP_COLOR;
  }
  if (c.type === 'poster') data.band = p.theme.palettes[bandOf(p, c)];
  return {
    type: c.type,
    blocks: c.blocks,
    data,
    theme: p.theme.palettes[c.palette] ?? Object.values(p.theme.palettes)[0] ?? EDITORIAL_THEME.palettes['color 1'],
    caption: c.caption,
    transition: p.transition,
    hold: c.hold,
  };
}

/** The color set of a poster's band: the one chosen, or the one after the card's. */
export function bandOf(p: Project, c: ProjectCard): string {
  const sets = Object.keys(p.theme.palettes);
  const chosen = String(c.data.bottomColor ?? '');
  return sets.includes(chosen) ? chosen : sets[(Math.max(0, sets.indexOf(c.palette)) + 1) % sets.length];
}

/** The cards a grid card shows, in its order. One that was deleted is no longer among them. */
export function linkedCards(p: Project, grid: ProjectCard): ProjectCard[] {
  const ids = Array.isArray(grid.data.cells) ? (grid.data.cells as string[]) : [];
  return ids.flatMap((id) => p.cards.find((c) => c.id === id && c.type !== 'grid') ?? []).slice(0, GRID_MAX);
}

/** Whether these cards can be put together on a grid card. */
export const canMerge = (cards: ProjectCard[]): boolean => cards.length >= GRID_MIN && cards.length <= GRID_MAX && cards.every((c) => c.type !== 'grid');

/** A grid card that shows the cards of `ids`. */
export function gridCard(p: Project, ids: string[]): ProjectCard {
  const card = newCard(p, 'grid');
  card.data.cells = [...ids];
  card.palette = p.cards.find((c) => c.id === ids[0])?.palette ?? card.palette;
  return card;
}

/** The grid cards that would be left with nothing once the cards of `going` are deleted. */
export function emptiedGrids(p: Project, going: ReadonlySet<string>): string[] {
  return p.cards.flatMap((c) => {
    if (c.type !== 'grid' || going.has(c.id)) return [];
    const linked = linkedCards(p, c);
    return linked.length && linked.every((x) => going.has(x.id)) ? [c.id] : [];
  });
}

/** The cards that are in the video, in order. */
export const shownCards = (p: Project): ProjectCard[] => p.cards.filter((c) => !c.hidden);

/** What a point of a "Recap" says before anything is typed: the line under its card, or its title. */
export function pointWords(p: Project, c: ProjectCard): string {
  return cardCaption(cardSpec(p, c)).line.trim() || (typeof c.data.title === 'string' ? c.data.title.trim() : '');
}

/** A "Recap"'s points as saved; untouched, those of the first cards. */
export function recapPoints(p: Project): ProjectPoint[] {
  if (p.outro.points) return p.outro.points;
  return shownCards(p)
    .map((c) => ({ card: c.id, text: pointWords(p, c) }))
    .filter((point) => point.text)
    .slice(0, 3);
}

/** The points that show: those with words, from a card that is in the video. */
function specPoints(p: Project): RecapPoint[] {
  const shown = shownCards(p);
  return recapPoints(p)
    .flatMap((point) => {
      const card = shown.find((c) => c.id === point.card);
      if (!card || !point.text.trim()) return [];
      const spec = cardSpec(p, card);
      return [{ kicker: cardCaption(spec).kicker, text: point.text, theme: spec.theme }];
    })
    .slice(0, 3);
}

/** Project → engine deck (hidden cards left out). `urlOf` turns an `assets/...` name into a loadable URL. */
export function toDeckSpec(p: Project, urlOf: (asset: string) => string | undefined = () => undefined): DeckSpec {
  const wall = p.wallpaper;
  const image = wall && urlOf(wall.image);
  return {
    format: p.format,
    background: p.theme.background,
    wallpaper: wall && image ? { image, frame: wall.frame, blur: wall.blur ? wall.amount / 100 : 0 } : undefined,
    shell: deriveTheme(p.theme.colors).shell,
    fonts: p.fonts,
    back: { pattern: p.theme.back, colors: p.theme.colors },
    header: p.header,
    intro: {
      ...p.intro,
      image: p.intro.image ? urlOf(p.intro.image) : undefined,
      before: p.intro.before ? urlOf(p.intro.before) : undefined,
      after: p.intro.after ? urlOf(p.intro.after) : undefined,
      color: p.intro.palette ? p.theme.palettes[p.intro.palette] : undefined,
    },
    outro: { ...p.outro, points: p.outro.template === 'recap' ? specPoints(p) : undefined, color: p.outro.palette ? p.theme.palettes[p.outro.palette] : undefined },
    cards: shownCards(p).map((c) => cardSpec(p, c, urlOf)),
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function parseIntro(v: unknown, base: Project['intro']): Project['intro'] {
  if (!isObj(v)) return base;
  const template = OPENING_TEMPLATES.find((t) => t.id === v.template)?.id;
  const asset = (x: unknown): string | undefined => (typeof x === 'string' && x.startsWith(ASSET_PREFIX) ? x : undefined);
  return {
    ...base,
    ...(v as object),
    hold: seconds(v.hold),
    hidden: v.hidden === true,
    template: template === 'stack' ? undefined : template,
    image: asset(v.image),
    before: asset(v.before),
    after: asset(v.after),
    beforeFrame: isObj(v.beforeFrame) ? framingOf(v.beforeFrame) : undefined,
    afterFrame: isObj(v.afterFrame) ? framingOf(v.afterFrame) : undefined,
    palette: typeof v.palette === 'string' ? v.palette : undefined,
  };
}

function parseOutro(v: unknown, base: Project['outro']): Project['outro'] {
  if (!isObj(v)) return base;
  const template = CLOSING_TEMPLATES.find((t) => t.id === v.template)?.id;
  return {
    ...base,
    ...(v as object),
    hold: seconds(v.hold) ?? base.hold,
    hidden: v.hidden === true,
    template: template === 'grid' ? undefined : template,
    name: typeof v.name === 'string' ? v.name : undefined,
    qr: v.qr === false ? false : undefined,
    palette: typeof v.palette === 'string' ? v.palette : undefined,
    points: Array.isArray(v.points)
      ? v.points.slice(0, 3).map((x) => ({ card: isObj(x) && typeof x.card === 'string' ? x.card : '', text: isObj(x) && typeof x.text === 'string' ? x.text : '' }))
      : undefined,
  };
}

/** Forces `v` into the shape `f` describes; anything of the wrong type falls back to `def`. */
function coerce(f: Field, v: unknown, def: unknown): unknown {
  switch (f.kind) {
    case 'text':
    case 'multiline': {
      const text = typeof v === 'string' ? v : typeof def === 'string' ? def : '';
      return f.limit === undefined ? text : [...text].slice(0, f.limit).join('');
    }
    case 'image':
    case 'color':
      return typeof v === 'string' ? v : typeof def === 'string' ? def : '';
    case 'check':
      return typeof v === 'boolean' ? v : def === true;
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) ? v : typeof def === 'number' ? def : 0;
    case 'select':
      return typeof v === 'string' && f.options.includes(v) ? v : typeof def === 'string' ? def : (f.options[0] ?? '');
    case 'group': {
      const d = isObj(def) ? def : (defaultFor(f) as Record<string, unknown>);
      const src = isObj(v) ? v : {};
      return Object.fromEntries(f.fields.map((g) => [g.key, coerce(g, src[g.key], d[g.key])]));
    }
    case 'list':
      return Array.isArray(v) ? v.map((x) => coerce(f.item, x, defaultFor(f.item))) : Array.isArray(def) ? structuredClone(def) : [];
  }
}

/** A saved length in seconds, if it is one. */
const seconds = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

export function parseWallpaper(v: unknown): ProjectWallpaper | undefined {
  if (!isObj(v) || typeof v.image !== 'string' || !v.image.startsWith(ASSET_PREFIX)) return undefined;
  const amount = typeof v.amount === 'number' && Number.isFinite(v.amount) ? Math.min(100, Math.max(1, Math.round(v.amount))) : BLUR_AMOUNT;
  return { image: v.image, frame: framingOf(v.frame), blur: v.blur === true, amount };
}

function parseCarried(v: unknown): Carried | undefined {
  if (!isObj(v)) return undefined;
  const out: Carried = {};
  const { body, list } = v;
  if (isObj(body) && typeof body.value === 'string' && isStrings(body.seen)) out.body = { value: body.value, seen: body.seen };
  if (isObj(list) && isStrings(list.value) && isStrings(list.seen)) out.list = { value: list.value, seen: list.seen };
  return out.body || out.list ? out : undefined;
}

/** One side of a card (what it is and holds), checked like the card itself. */
function parseSide(c: Record<string, unknown>, raw: Record<string, unknown>): { type: string; blocks?: BlockKind[]; data: Record<string, unknown> } {
  const type = c.type as string;
  const own = templateBlocks(type);
  const blocks = own && (parseBlocks(c.blocks) ?? own);
  const data = sanitizeData(rendererFor({ type, blocks }), raw);
  // content of blocks the card does not have now is kept too, and checked the same way
  for (const f of ALL_BLOCK_FIELDS) if (f.key in raw) data[f.key] = coerce(f, raw[f.key], data[f.key]);
  return { type, blocks, data };
}

function parseSlideSource(v: unknown): SlideSource | undefined {
  if (!isObj(v) || typeof v.file !== 'string' || typeof v.n !== 'number') return undefined;
  const o = v.other;
  const other = isObj(o) && typeof o.type === 'string' && CARD_TYPES[o.type] && isObj(o.data) ? parseSide(o, o.data) : undefined;
  return {
    file: v.file,
    n: v.n,
    mode: v.mode === 'picture' ? 'picture' : 'card',
    ...(v.kind === 'pdf' ? { kind: 'pdf' as const } : {}),
    title: typeof v.title === 'string' ? v.title : '',
    ...(other ? { other } : {}),
    ...(typeof v.note === 'string' ? { note: v.note } : {}),
  };
}

/** Card data checked against the type's fields (wrong types are replaced by the type's defaults). */
export function sanitizeData(type: { fields: Field[]; defaults: unknown }, raw: Record<string, unknown>): Record<string, unknown> {
  const defaults = type.defaults as Record<string, unknown>;
  const out: Record<string, unknown> = { ...raw };
  for (const f of type.fields) out[f.key] = coerce(f, raw[f.key], structuredClone(defaults[f.key]));
  return out;
}

/** The one way of arriving that most cards of an older project used (its first card always flipped). */
function commonTransition(cards: unknown[]): TransitionKind {
  const flips = cards.slice(1).filter((c) => isObj(c) && c.transition === 'flip').length;
  return flips * 2 > cards.length - 1 ? 'flip' : 'swipe';
}

/** The spell's foil was a switch over any layout; now it is a layout of its own, over the borderless card. */
function migrateFoil(raw: Record<string, unknown>): Record<string, unknown> {
  const { foil, foilStyle: _style, foilTune: _tune, ...rest } = raw;
  return foil === true && rest.layout === 'borderless' ? { ...rest, layout: 'borderless-foil' } : rest;
}

/** Middle colors the app used to put on a cover by itself. */
const FILLED_ACCENTS = ['#7a5c8e', '#d8668a'];

/** Validates parsed JSON and fills gaps; throws a readable error for anything unusable. */
function parseHeader(json: unknown, base: Project['header']): Project['header'] {
  if (!isObj(json)) return base;
  const out = { ...base, ...(json as object) };
  if (typeof out.footer !== 'string') out.footer = base.footer;
  return out;
}

export function parseProject(json: unknown): Project {
  if (!isObj(json)) throw new Error('project.json is not an object');
  if (json.version !== 1 && json.version !== 2) throw new Error(`Unsupported project version: ${String(json.version)}`);
  const base = blankProject();
  const theme = isObj(json.theme) ? json.theme : {};
  const oldSets = isObj(theme.palettes) ? theme.palettes : {};
  const cardsIn = Array.isArray(json.cards) ? json.cards : [];
  const cards = cardsIn.map((c, i): ProjectCard => {
    if (!isObj(c) || typeof c.type !== 'string') throw new Error(`Card ${i + 1} has no type`);
    if (!CARD_TYPES[c.type]) throw new Error(`Card ${i + 1}: unknown card type "${c.type}"`);
    let raw = migrateChart(isObj(c.data) ? c.data : {});
    // a cover from before the theme choice: a hex someone set stays, the ones the app filled in do not
    if (c.type === 'cover' && !('middle' in raw) && isHex(raw.accent) && !FILLED_ACCENTS.includes(raw.accent.toLowerCase())) raw = { ...raw, middle: raw.accent };
    if (c.type === 'collectible') raw = migrateFoil(raw);
    const { blocks, data } = parseSide(c, raw);
    return {
      id: typeof c.id === 'string' ? c.id : uid(),
      type: c.type,
      blocks,
      data,
      palette: typeof c.palette === 'string' ? c.palette : '',
      caption:
        isObj(c.caption) && typeof c.caption.kicker === 'string' && typeof c.caption.line === 'string'
          ? { kicker: c.caption.kicker, line: c.caption.line }
          : undefined,
      // a hold set when cards rested for less by themselves is dropped: every card takes the new rest
      hold: json.cardRest === CARD_REST && typeof c.hold === 'number' && Number.isFinite(c.hold) && c.hold >= 0 ? c.hold : undefined,
      carried: parseCarried(c.carried),
      slide: parseSlideSource(c.slide),
      hidden: c.hidden === true || undefined,
    };
  });
  // the five colors are the source of truth: what they derive replaces whatever was stored
  const saved = Array.isArray(theme.colors) && theme.colors.length === 5 && theme.colors.every(isHex) ? (theme.colors as string[]) : undefined;
  // the back pattern as saved, else the one of the preset with these colors
  const back =
    BACK_PATTERNS.find((b) => b === theme.back) ?? THEME_PRESETS.find((t) => t.colors.join() === saved?.join().toLowerCase())?.back ?? base.theme.back;
  const out: Project = {
    version: 2,
    cardRest: CARD_REST,
    transition: json.version === 1 ? commonTransition(cardsIn) : (TRANSITIONS.find((t) => t === json.transition) ?? base.transition),
    name: typeof json.name === 'string' ? json.name : base.name,
    format: json.format === '16:9' || json.format === '4:5' ? json.format : '9:16',
    theme: { background: base.theme.background, palettes: oldSets as Record<string, FaceTheme>, colors: base.theme.colors, back },
    wallpaper: parseWallpaper(json.wallpaper),
    themeId: typeof json.themeId === 'string' ? json.themeId : undefined,
    fonts: parseFonts(json.fonts),
    header: parseHeader(json.header, base.header),
    intro: parseIntro(json.intro, base.intro),
    outro: parseOutro(json.outro, base.outro),
    cards,
  };
  // puts every card on one of the five derived sets, by its position among the old ones
  applyColors(out, saved ?? (Object.keys(oldSets).length ? baseColorsOf(theme.background, oldSets) : base.theme.colors));
  return out;
}
