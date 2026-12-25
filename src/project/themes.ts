/**
 * The user's own themes: a look saved by name, to put on any project. A project keeps its own copy
 * of the look it was given, so changing or deleting a theme leaves other projects as they are.
 */
import { BACK_PATTERNS, type BackPattern } from '../engine/backs';
import { parseFonts, type Fonts } from '../engine/fonts';
import { isHex } from './color';
import { applyColors, parseWallpaper, type Project, type ProjectWallpaper } from './schema';

/** What a theme holds. The video's header and footer are the project's, not the theme's. */
export interface Look {
  colors: string[];
  back: BackPattern;
  fonts: Fonts;
  wallpaper?: ProjectWallpaper;
}

export interface CustomTheme extends Look {
  id: string;
  name: string;
}

export const NAME_LIMIT = 24;

export const lookOf = (p: Project): Look => ({
  colors: [...p.theme.colors],
  back: p.theme.back,
  fonts: { ...p.fonts },
  wallpaper: p.wallpaper && { ...p.wallpaper, frame: { ...p.wallpaper.frame } },
});

const keyOf = ({ colors, back, fonts, wallpaper: w }: Look): string =>
  JSON.stringify([
    colors.map((c) => c.toLowerCase()),
    back,
    fonts.title,
    fonts.body,
    fonts.size,
    w ? [w.image, w.frame.fit, w.frame.zoom, w.frame.x, w.frame.y, w.blur, w.blur ? w.amount : 0] : null,
  ]);

/** Whether two looks give the same video. */
export const sameLook = (a: Look, b: Look): boolean => keyOf(a) === keyOf(b);

/** Gives the project a saved theme's whole look, its wallpaper or lack of one included. */
export function applyTheme(p: Project, t: CustomTheme): void {
  applyColors(p, t.colors, t.back);
  p.fonts = { ...t.fonts };
  if (t.wallpaper) p.wallpaper = { ...t.wallpaper, frame: { ...t.wallpaper.frame } };
  else delete p.wallpaper;
  p.themeId = t.id;
}

/** `name`, or `name 2`, `name 3`…: the first that no theme has. */
export function freeName(name: string, themes: CustomTheme[]): string {
  const taken = new Set(themes.map((t) => t.name.toLowerCase()));
  const base = name.replace(/ \d+$/, '');
  for (let n = 1; ; n++) {
    const out = n === 1 ? name : `${base} ${n}`;
    if (!taken.has(out.toLowerCase())) return out;
  }
}

/** Saved themes as read from disk; an entry that cannot be used is left out. */
export function parseThemes(json: unknown): CustomTheme[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((v): CustomTheme[] => {
    const t = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const back = BACK_PATTERNS.find((b) => b === t.back);
    const { colors } = t;
    if (typeof t.id !== 'string' || typeof t.name !== 'string' || !back || !Array.isArray(colors) || colors.length !== 5 || !colors.every(isHex)) return [];
    return [{ id: t.id, name: t.name, colors: colors as string[], back, fonts: parseFonts(t.fonts), wallpaper: parseWallpaper(t.wallpaper) }];
  });
}
