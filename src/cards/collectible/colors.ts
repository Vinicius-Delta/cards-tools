/**
 * The colors a collectible card may take: the theme's (the card's own color set, the default) or one
 * of a few templates, by family, for each kind of card.
 */
import { luminance } from '../../project/color';
import type { FaceTheme } from '../../engine/types';
import type { IconKind } from './icons';

export type Model = 'creature' | 'spell' | 'duel' | 'impact' | 'immersive';
export const MODELS: { id: Model; label: string }[] = [
  { id: 'creature', label: 'Creature' },
  { id: 'spell', label: 'Spell' },
  { id: 'duel', label: 'Duel' },
  { id: 'impact', label: 'Impact' },
  { id: 'immersive', label: 'Immersive' },
];

export interface Template {
  id: string;
  label: string;
  color: string;
}

/** A creature's eight types: the card's color for each, and the color of its mark. */
export const TYPES: (Template & { id: IconKind })[] = [
  { id: 'grass', label: 'Grass', color: '#5cb82f' },
  { id: 'fire', label: 'Fire', color: '#f2663a' },
  { id: 'water', label: 'Water', color: '#3fa6ea' },
  { id: 'lightning', label: 'Lightning', color: '#f5bd2a' },
  { id: 'psychic', label: 'Psychic', color: '#ae66c4' },
  { id: 'fighting', label: 'Fighting', color: '#c8764c' },
  { id: 'darkness', label: 'Darkness', color: '#63636f' },
  { id: 'metal', label: 'Metal', color: '#9aa6b2' },
];

export const TEMPLATES: Record<Model, Template[]> = {
  creature: TYPES,
  spell: [
    { id: 'white', label: 'White', color: '#f3ebbd' },
    { id: 'blue', label: 'Blue', color: '#9fd6f4' },
    { id: 'black', label: 'Black', color: '#bfb3b0' },
    { id: 'red', label: 'Red', color: '#f4a085' },
    { id: 'green', label: 'Green', color: '#93cba6' },
  ],
  duel: [
    { id: 'beige', label: 'Beige', color: '#d3ac7c' },
    { id: 'orange', label: 'Orange', color: '#cc7c42' },
    { id: 'purple', label: 'Purple', color: '#8e5ba8' },
    { id: 'black', label: 'Black', color: '#33313a' },
    { id: 'green', label: 'Green', color: '#1f9d86' },
    { id: 'magenta', label: 'Magenta', color: '#b8447f' },
  ],
  // an impact card's color is its rarity's, and an immersive card's is its art's
  impact: [],
  immersive: [],
};

/** Every template id, once: what the card's color field may hold besides the theme. */
export const COLOR_IDS = ['auto', 'theme', ...new Set(Object.values(TEMPLATES).flatMap((list) => list.map((t) => t.id)))];

export const BORDERS: Template[] = [
  { id: 'gold', label: 'Gold', color: '#d4ad48' },
  { id: 'silver', label: 'Silver', color: '#aeb6c2' },
  { id: 'bronze', label: 'Bronze', color: '#b4713f' },
  { id: 'black', label: 'Black', color: '#141116' },
  { id: 'white', label: 'White', color: '#ece9e2' },
];
/** `auto` is the card's own border, one for each kind. A spell's is always its own, solid black. */
export const BORDER_IDS = ['auto', ...BORDERS.map((b) => b.id)];
export const OWN_BORDER: Record<Model, string> = { creature: '#cfd4da', spell: '#141116', duel: '#2c2936', impact: '#141116', immersive: '#3b434e' };

/** The kinds a card can be given. The others wait for more work: cards that have them still draw. */
export const OFFERED: Model[] = ['spell', 'impact', 'immersive'];

/** A spell card's layouts: the art in its frame, run out to the black border, or all over the card. */
export type Layout = 'regular' | 'extended' | 'borderless' | 'borderless-foil';
export const LAYOUTS: { id: Layout; label: string }[] = [
  { id: 'regular', label: 'Regular' },
  { id: 'extended', label: 'Extended art' },
  { id: 'borderless', label: 'Borderless' },
  // the borderless card with the holo over it (foil-v.ts): the only spell that has a foil
  { id: 'borderless-foil', label: 'Borderless Foil' },
];
export const layoutOf = (v: unknown): Layout => LAYOUTS.find((l) => l.id === v)?.id ?? 'regular';

export const modelOf = (v: unknown): Model => (v === 'creature' || v === 'duel' || v === 'impact' || v === 'immersive' ? v : 'spell');

/**
 * The card's color: the template picked for this kind of card, the theme's, or, left alone (`auto`),
 * a creature's type color and the theme's for the other kinds.
 */
export const baseColor = (model: Model, choice: unknown, theme: FaceTheme, type?: unknown): string =>
  TEMPLATES[model].find((t) => t.id === choice)?.color ?? (model === 'creature' && choice !== 'theme' ? TYPES.find((t) => t.id === type)?.color : undefined) ?? theme.top;

export const borderColor = (model: Model, choice: unknown): string => (model === 'spell' ? undefined : BORDERS.find((t) => t.id === choice)?.color) ?? OWN_BORDER[model];

export const isDark = (hex: string): boolean => luminance(hex) < 0.22;

export const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
export const alpha = (hex: string, a: number): string => `rgba(${rgb(hex).join(',')},${a})`;
