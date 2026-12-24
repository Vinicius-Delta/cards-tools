/**
 * The middle color of the cover's gradient. It is picked for the theme and the card's color, or the
 * person chooses: a letter A to E follows the theme, a hex stays as it is.
 */
import { isHex, mix, toOklch } from './color';
import { deriveTheme, paletteName, readableBackground, THEME_PRESETS } from './theme';

const LETTERS = 'ABCDE';

/** For each built-in theme, the color that goes with card colors A to E, picked by eye. */
export const MIDDLE_PICKS: Record<string, string> = {
  Editorial: 'CCAEA',
  Midnight: 'CCAED',
  Ocean: 'DCDEA',
  Citrus: 'BEBEB',
  Riso: 'EEBCB',
  Blueprint: 'DDEBC',
  Terracotta: 'CCABC',
  Swiss: 'EDEBC',
  Gazette: 'DDEBD',
  Dawn: 'CCBBC',
};

const lab = (hex: string): number[] => {
  const o = toOklch(hex);
  return [o.l, o.c * Math.cos(o.h), o.c * Math.sin(o.h)];
};

/** Which of the five colors (0 to 4) goes with card color `card` when nobody has chosen. */
export function autoMiddle(colors: string[], card: number): number {
  const key = colors.join().toLowerCase();
  const preset = THEME_PRESETS.find((t) => t.colors.join().toLowerCase() === key);
  const pick = preset && MIDDLE_PICKS[preset.name]?.[card];
  if (pick) return LETTERS.indexOf(pick);
  // colors of one's own: apart from the card's color, little changed to stay readable, a clean blend
  const face = deriveTheme(colors).palettes[paletteName(card)];
  if (!face) return 0;
  const dark = toOklch(face.ink).l < toOklch(face.top).l;
  const score = (color: string): number => {
    const mid = readableBackground(color, [face.ink, face.muted], 4.5, dark);
    const away = (a: string, b: string): number => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
    const apart = away(mid, face.top);
    const mud = Math.max(0, (toOklch(face.top).c + toOklch(mid).c) / 2 - toOklch(mix(face.top, mid, 0.5)).c);
    return Math.min(apart, 0.22) - 1.2 * away(mid, color) - 1.5 * mud - (apart < 0.07 ? 0.3 : 0);
  };
  const others = colors.map((c, i) => ({ i, s: i === card ? -Infinity : score(c) }));
  return others.sort((a, b) => b.s - a.s)[0].i;
}

export type MiddleChoice = { kind: 'auto' | 'letter' | 'hex'; hex: string; letter: string };

/** What a stored choice ('' for automatic, 'A' to 'E', or a hex) comes to in this theme. */
export function middleColor(colors: string[], card: number, choice: unknown): MiddleChoice {
  const c = typeof choice === 'string' ? choice : '';
  if (isHex(c as unknown)) return { kind: 'hex', hex: c, letter: '' };
  const chosen = c.length === 1 ? LETTERS.indexOf(c) : -1;
  const i = chosen >= 0 ? chosen : autoMiddle(colors, card);
  return { kind: chosen >= 0 ? 'letter' : 'auto', hex: colors[i], letter: LETTERS[i] };
}
