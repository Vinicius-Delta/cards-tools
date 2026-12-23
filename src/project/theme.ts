/**
 * Five main colors → page background, card color sets and page text, all readable (WCAG AA).
 * The five colors are stored as written; only the derived shades move when contrast needs it.
 * Color 1 is the page; every color (1 included) also gives one card color set.
 */
import type { BackPattern } from '../engine/backs';
import type { FaceTheme, ShellColors } from '../engine/types';
import { contrast, fromOklch, mix, toOklch, withLightness } from './color';

/** `fonts`: the pair recommended for the theme, applied when it is picked (and free to change after). */
export interface ThemePreset {
  name: string;
  back: BackPattern;
  colors: string[];
  fonts: { title: string; body: string };
  /**
   * The color that identifies the theme, for the holographic badge: `color` while the theme's color
   * number `from` is as the preset has it, and that color once it is edited.
   */
  holo: { color: string; from: number; solid?: boolean };
}

export const THEME_PRESETS: ThemePreset[] = [
  { name: 'Editorial', back: 'arches', colors: ['#e7e4df', '#a3b586', '#e4bd7c', '#262523', '#ab9cd6'], fonts: { title: 'Figtree', body: 'Figtree' }, holo: { color: '#e4bd7c', from: 2 } },
  { name: 'Midnight', back: 'orbits', colors: ['#121318', '#2b2f45', '#6c5ce7', '#14b8a6', '#f4f1ea'], fonts: { title: 'Gloock', body: 'Inter' }, holo: { color: '#6c5ce7', from: 2 } },
  { name: 'Ocean', back: 'waves', colors: ['#eaf2f4', '#0f4c5c', '#5fa8d3', '#bee9e8', '#f26a4b'], fonts: { title: 'Bitter', body: 'Raleway' }, holo: { color: '#3f97d0', from: 2 } },
  { name: 'Citrus', back: 'citrus', colors: ['#fbf7ec', '#f2c14e', '#e4572e', '#2e4a3b', '#a8c686'], fonts: { title: 'Spectral', body: 'Karla' }, holo: { color: '#8cbf4a', from: 4 } },
  { name: 'Riso', back: 'riso', colors: ['#f3eee1', '#ff6f91', '#3457d5', '#1d1b38', '#ffd23f'], fonts: { title: 'Fraunces', body: 'Space Grotesk' }, holo: { color: '#ff6f91', from: 1 } },
  { name: 'Blueprint', back: 'blueprint', colors: ['#0f2f57', '#1d4e89', '#9fd8e8', '#0a1a30', '#eef4fb'], fonts: { title: 'IBM Plex Mono', body: 'Inter' }, holo: { color: '#4fc3dd', from: 2 } },
  { name: 'Terracotta', back: 'steps', colors: ['#f1e6d6', '#c4623f', '#e2a857', '#3b2a22', '#8b9a64'], fonts: { title: 'DM Serif Display', body: 'DM Sans' }, holo: { color: '#c4623f', from: 1 } },
  { name: 'Swiss', back: 'swiss', colors: ['#f2f2ee', '#d7261e', '#c9c9c2', '#111111', '#ffffff'], fonts: { title: 'Archivo', body: 'Archivo' }, holo: { color: '#d7261e', from: 1, solid: true } },
  { name: 'Gazette', back: 'sunburst', colors: ['#efeee8', '#14140f', '#b9b6aa', '#1f3bd1', '#ffffff'], fonts: { title: 'Playfair Display', body: 'Source Serif 4' }, holo: { color: '#1f3bd1', from: 3 } },
  { name: 'Dawn', back: 'mosaic', colors: ['#f6f1f8', '#cdb8f0', '#ffc4a8', '#3d2a52', '#b9e6d3'], fonts: { title: 'Outfit', body: 'Outfit' }, holo: { color: '#b79be8', from: 1 } },
];

/** Minimum for any text (AA, normal size). */
export const AA = 4.5;
/** Main text aims higher, which leaves room for the muted shade and the tinted chip fills. */
const INK_TARGET = 7;
/** The floor shadow darkens the page around the captions (see engine/deck.ts). */
const SHADOW = { color: '#3a312a', opacity: 0.22 };
const BLACK = '#000000';
const WHITE = '#ffffff';

/** True when dark text reads better than light text on `bg`. */
const wantsDarkText = (bg: string): boolean => contrast(BLACK, bg) >= contrast(WHITE, bg);

const lowest = (color: string, backgrounds: string[]): number => Math.min(...backgrounds.map((b) => contrast(color, b)));

/** `color`, lightened or darkened just enough for `text` colors to reach `target` on it. */
export function readableBackground(color: string, text: string[], target: number, dark: boolean, also: (bg: string) => string[] = () => []): string {
  let l = toOklch(color).l;
  let out = color.toLowerCase();
  const fails = (bg: string): boolean => text.some((t) => lowest(t, [bg, ...also(bg)]) < target);
  while (fails(out) && (dark ? l < 1 : l > 0)) {
    l += dark ? 0.01 : -0.01;
    out = withLightness(color, l);
  }
  return out;
}

/** A text shade in the hue of `source` that reaches `target` on every background. */
function textShade(source: string, backgrounds: string[], start: number, target: number, dark: boolean): string {
  const { c, h } = toOklch(source);
  const chroma = Math.min(c, 0.07);
  for (let l = start; dark ? l >= 0 : l <= 1; l += dark ? -0.01 : 0.01) {
    const shade = fromOklch(l, chroma, h);
    if (lowest(shade, backgrounds) >= target) return shade;
  }
  return dark ? BLACK : WHITE;
}

export interface CardColors extends FaceTheme {
  aa: true;
}

export interface DerivedTheme {
  background: string;
  palettes: Record<string, CardColors>;
  shell: ShellColors;
  /** Per main color: the background shade had to move away from the color as written. */
  adjusted: boolean[];
}

export const paletteName = (i: number): string => `color ${i + 1}`;

/**
 * The badge color of a theme. `back` tells which preset it came from, since a preset's back stays
 * when its colors are edited; without a preset, the most vivid color is used.
 */
function holoOf(colors: string[], back?: BackPattern): NonNullable<FaceTheme['holo']> {
  const preset = THEME_PRESETS.find((t) => t.back === back);
  const from = preset?.holo.from ?? 0;
  const color = preset
    ? colors[from].toLowerCase() === preset.colors[from]
      ? preset.holo.color
      : colors[from]
    : [...colors].sort((a, b) => toOklch(b).c - toOklch(a).c)[0];
  const deepest = colors.map(toOklch).sort((a, b) => a.l - b.l)[0];
  return { color, ink: fromOklch(0.24, Math.min(deepest.c, 0.06), deepest.h), solid: preset?.holo.solid };
}

export function deriveTheme(colors: string[], back?: BackPattern): DerivedTheme {
  const holo = holoOf(colors, back);
  const adjusted: boolean[] = [];

  const page = colors[0];
  const pageDark = wantsDarkText(page);
  const shaded = (bg: string): string[] => [mix(bg, SHADOW.color, SHADOW.opacity)];
  const background = readableBackground(page, [pageDark ? BLACK : WHITE], 6, pageDark, shaded);
  const behind = [background, ...shaded(background)];
  const strong = textShade(page, behind, pageDark ? 0.24 : 0.97, INK_TARGET - 1, pageDark);
  const shell: ShellColors = {
    strong,
    text: textShade(page, behind, pageDark ? 0.3 : 0.94, INK_TARGET - 1, pageDark),
    muted: textShade(page, behind, pageDark ? 0.55 : 0.75, AA + 0.05, pageDark),
  };

  const palettes: Record<string, CardColors> = {};
  colors.forEach((color, i) => {
    const dark = wantsDarkText(color);
    // the page color's card is lifted a little so it does not melt into the page
    const base = i === 0 ? withLightness(color, toOklch(color).l + (toOklch(color).l > 0.9 ? -0.04 : 0.05)) : color.toLowerCase();
    const top = readableBackground(base, [dark ? BLACK : WHITE], INK_TARGET + 0.5, dark);
    // the gradient only moves away from the text color, so contrast never drops toward the bottom
    const bottom = withLightness(top, toOklch(top).l + (dark ? 0.04 : -0.05));
    const backgrounds = [top, bottom];
    palettes[paletteName(i)] = {
      top,
      bottom,
      ink: textShade(color, backgrounds, dark ? 0.27 : 0.97, INK_TARGET, dark),
      muted: textShade(color, backgrounds, dark ? 0.5 : 0.82, AA + 0.05, dark),
      aa: true,
      holo,
    };
    adjusted.push((i === 0 ? background : top) !== color.toLowerCase());
  });

  return { background, palettes, shell, adjusted };
}
