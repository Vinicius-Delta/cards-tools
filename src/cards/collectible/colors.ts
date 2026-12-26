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

/** A creature's eight types: each a color and a mark. */
export const TYPES: (Template & { id: IconKind; ink: string })[] = [
  { id: 'grass', label: 'Grass', color: '#54ad52', ink: '#101512' },
  { id: 'fire', label: 'Fire', color: '#d93a3f', ink: '#1a0b0b' },
  { id: 'water', label: 'Water', color: '#2ea2da', ink: '#08141c' },
  { id: 'lightning', label: 'Lightning', color: '#f3b12b', ink: '#1f1503' },
  { id: 'psychic', label: 'Psychic', color: '#8d4a9e', ink: '#ffffff' },
  { id: 'fighting', label: 'Fighting', color: '#c2562c', ink: '#180c06' },
  { id: 'darkness', label: 'Darkness', color: '#2f333a', ink: '#ffffff' },
  { id: 'metal', label: 'Metal', color: '#aeada6', ink: '#16181a' },
];

export const TEMPLATES: Record<Model, Template[]> = {
  creature: TYPES,
  // five pale tints, each with its mark in black
  spell: [
    { id: 'white', label: 'White', color: '#fbf6d2' },
    { id: 'blue', label: 'Blue', color: '#a9e0fa' },
    { id: 'black', label: 'Black', color: '#cbc1bf' },
    { id: 'red', label: 'Red', color: '#f9aa8f' },
    { id: 'green', label: 'Green', color: '#9bd3ae' },
  ],
  duel: [
    { id: 'beige', label: 'Beige', color: '#cdae74' },
    { id: 'orange', label: 'Orange', color: '#c4753a' },
    { id: 'purple', label: 'Purple', color: '#8b5fa6' },
    { id: 'black', label: 'Black', color: '#2c2b31' },
    { id: 'green', label: 'Green', color: '#1f9b8a' },
    { id: 'magenta', label: 'Magenta', color: '#b73c8d' },
  ],
};

/** Every template id, once: what the card's color field may hold besides the theme. */
export const COLOR_IDS = ['theme', ...new Set(Object.values(TEMPLATES).flatMap((list) => list.map((t) => t.id)))];

export const BORDERS: Template[] = [
  { id: 'gold', label: 'Gold', color: '#d3a73c' },
  { id: 'silver', label: 'Silver', color: '#b9c3cf' },
  { id: 'bronze', label: 'Bronze', color: '#b4713f' },
  { id: 'black', label: 'Black', color: '#17151a' },
  { id: 'white', label: 'White', color: '#eeece6' },
];
export const BORDER_IDS = ['theme', ...BORDERS.map((b) => b.id)];

export const modelOf = (v: unknown): Model => (v === 'spell' || v === 'duel' ? v : 'creature');

/** The card's color: the template picked for this kind of card, or the theme's. */
export const baseColor = (model: Model, choice: unknown, theme: FaceTheme): string => TEMPLATES[model].find((t) => t.id === choice)?.color ?? theme.top;

export const borderColor = (choice: unknown, theme: FaceTheme): string => BORDERS.find((t) => t.id === choice)?.color ?? theme.holo?.color ?? BORDERS[0].color;

export const isDark = (hex: string): boolean => luminance(hex) < 0.22;

export const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
export const alpha = (hex: string, a: number): string => `rgba(${rgb(hex).join(',')},${a})`;
