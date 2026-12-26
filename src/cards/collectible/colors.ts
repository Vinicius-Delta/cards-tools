/**
 * The colors a collectible card may take: the theme's (the card's own color set, the default) or one
 * of a few templates, by family, for each kind of card.
 */
import { luminance } from '../../project/color';
import type { FaceTheme } from '../../engine/types';
import type { IconKind } from './icons';

export type Model = 'creature' | 'spell' | 'duel';
export const MODELS: { id: Model; label: string }[] = [
  { id: 'creature', label: 'Creature' },
  { id: 'spell', label: 'Spell' },
  { id: 'duel', label: 'Duel' },
];

export interface Template {
  id: string;
  label: string;
  color: string;
}

/** A creature's eight types: the card's color for each, and the color of its mark. */
export const TYPES: (Template & { id: IconKind })[] = [
  { id: 'grass', label: 'Grass', color: '#4fae5c' },
  { id: 'fire', label: 'Fire', color: '#e8644a' },
  { id: 'water', label: 'Water', color: '#4aa8e6' },
  { id: 'lightning', label: 'Lightning', color: '#f2bb38' },
  { id: 'psychic', label: 'Psychic', color: '#a862bc' },
  { id: 'fighting', label: 'Fighting', color: '#c0704a' },
  { id: 'darkness', label: 'Darkness', color: '#55555f' },
  { id: 'metal', label: 'Metal', color: '#9aa3ad' },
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
};

/** Every template id, once: what the card's color field may hold besides the theme. */
export const COLOR_IDS = ['theme', ...new Set(Object.values(TEMPLATES).flatMap((list) => list.map((t) => t.id)))];

export const BORDERS: Template[] = [
  { id: 'gold', label: 'Gold', color: '#d4ad48' },
  { id: 'silver', label: 'Silver', color: '#aeb6c2' },
  { id: 'bronze', label: 'Bronze', color: '#b4713f' },
  { id: 'black', label: 'Black', color: '#141116' },
  { id: 'white', label: 'White', color: '#ece9e2' },
];
/** `auto` is the card's own border, one for each kind; `theme` follows the theme. */
export const BORDER_IDS = ['auto', 'theme', ...BORDERS.map((b) => b.id)];
export const OWN_BORDER: Record<Model, string> = { creature: '#d4ad48', spell: '#141116', duel: '#2c2936' };

export const modelOf = (v: unknown): Model => (v === 'spell' || v === 'duel' ? v : 'creature');

/** The card's color: the template picked for this kind of card, or the theme's. */
export const baseColor = (model: Model, choice: unknown, theme: FaceTheme): string => TEMPLATES[model].find((t) => t.id === choice)?.color ?? theme.top;

export const borderColor = (model: Model, choice: unknown, theme: FaceTheme): string =>
  BORDERS.find((t) => t.id === choice)?.color ?? (choice === 'theme' ? (theme.holo?.color ?? OWN_BORDER[model]) : OWN_BORDER[model]);

export const isDark = (hex: string): boolean => luminance(hex) < 0.22;

export const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
export const alpha = (hex: string, a: number): string => `rgba(${rgb(hex).join(',')},${a})`;
