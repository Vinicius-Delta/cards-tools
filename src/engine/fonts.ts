/**
 * The fonts a video can be set in. Every family is bundled with the app (OFL licensed, imported in
 * renderer/main.tsx), so a video looks the same on any machine.
 */

export type TypeSize = 'S' | 'M' | 'L';

export interface Fonts {
  title: string;
  body: string;
  size: TypeSize;
}

export const DEFAULT_FONTS: Fonts = { title: 'Figtree', body: 'Figtree', size: 'M' };

interface Family {
  serif?: boolean;
  /** Heaviest weight bundled; heavier requests are drawn at it rather than faked. */
  maxWeight: number;
  italic: boolean;
}

export const FONT_FAMILIES: Record<string, Family> = {
  Bitter: { serif: true, maxWeight: 700, italic: true },
  Figtree: { maxWeight: 700, italic: false },
  Gelasio: { serif: true, maxWeight: 700, italic: true },
  Gloock: { serif: true, maxWeight: 400, italic: false },
  Inter: { maxWeight: 700, italic: true },
  Karla: { maxWeight: 700, italic: true },
  Raleway: { maxWeight: 700, italic: true },
  Spectral: { serif: true, maxWeight: 700, italic: true },
  Archivo: { maxWeight: 700, italic: false },
  'DM Sans': { maxWeight: 700, italic: false },
  'DM Serif Display': { serif: true, maxWeight: 400, italic: false },
  Fraunces: { serif: true, maxWeight: 700, italic: false },
  'IBM Plex Mono': { maxWeight: 700, italic: false },
  Outfit: { maxWeight: 700, italic: false },
  'Playfair Display': { serif: true, maxWeight: 700, italic: false },
  'Source Serif 4': { serif: true, maxWeight: 700, italic: false },
  'Space Grotesk': { maxWeight: 700, italic: false },
};

/** Title and body pairings suggested at the top of the title menu (picked from fontpair.co). */
export const FONT_PAIRS: { title: string; body: string }[] = [
  { title: 'Gloock', body: 'Inter' },
  { title: 'Spectral', body: 'Karla' },
  { title: 'Bitter', body: 'Raleway' },
];

export const TYPE_SCALE: Record<TypeSize, number> = { S: 0.9, M: 1, L: 1.1 };

/** CSS font stack; the fallbacks only cover glyphs the bundled font lacks. */
export const fontStack = (name: string): string => {
  const family = FONT_FAMILIES[name]?.serif ? 'Georgia, "Times New Roman", serif' : '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
  return `"${name}", ${family}`;
};

/** Canvas font strings for one set of choices. */
export interface Typeface {
  /** Size factor for card and caption text. */
  k: number;
  title(weight: number, px: number): string;
  body(weight: number, px: number): string;
  /** The big display words (cover title, badge word, sticker glyph), slanted. */
  display(weight: number, px: number): string;
}

export function typeface(fonts: Fonts = DEFAULT_FONTS): Typeface {
  const font = (name: string, weight: number, px: number): string =>
    `${Math.min(weight, FONT_FAMILIES[name]?.maxWeight ?? 700)} ${px}px ${fontStack(name)}`;
  // Figtree, the default, has no italic of its own here: its display words are set in Gelasio.
  const display = fonts.title === 'Figtree' ? 'Gelasio' : fonts.title;
  return {
    k: TYPE_SCALE[fonts.size] ?? 1,
    title: (weight, px) => font(fonts.title, weight, px),
    body: (weight, px) => font(fonts.body, weight, px),
    display: (weight, px) => `${FONT_FAMILIES[display]?.italic ? 'italic ' : ''}${font(display, weight, px)}`,
  };
}

/** Fonts from a saved project; anything unknown falls back to the default. */
export function parseFonts(v: unknown): Fonts {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const family = (x: unknown, def: string): string => (typeof x === 'string' && Object.hasOwn(FONT_FAMILIES, x) ? x : def);
  return {
    title: family(o.title, DEFAULT_FONTS.title),
    body: family(o.body, DEFAULT_FONTS.body),
    size: o.size === 'S' || o.size === 'L' ? o.size : 'M',
  };
}
