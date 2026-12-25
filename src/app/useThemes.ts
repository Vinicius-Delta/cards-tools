/** The saved themes in the app: kept on disk, with the pictures their wallpapers use. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AssetStore } from '../project/assets';
import type { Project } from '../project/schema';
import { applyTheme, freeName, lookOf, NAME_LIMIT, parseThemes, type CustomTheme } from '../project/themes';

/** How long the note about a deleted theme stays. */
const UNDO_MS = 5000;

export interface ThemeLibrary {
  themes: CustomTheme[];
  /** A picture of a saved theme, to show it. */
  urlOf: (asset: string) => string | undefined;
  /** Saves the project's look as a new theme. */
  add: (name: string, project: Project) => CustomTheme;
  /** Puts the project's look in place of a theme's. */
  update: (id: string, project: Project) => void;
  /** Gives a theme's look to a project draft. */
  apply: (draft: Project, theme: CustomTheme) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  /** The theme just deleted, while it can come back. */
  deleted: CustomTheme | null;
  restore: () => void;
}

/** `assets` is the open project's store: pictures go from it into a theme, and back. */
export function useThemes(assets: AssetStore, onError: (message: string) => void): ThemeLibrary {
  const [themes, setThemes] = useState<CustomTheme[]>([]);
  const [deleted, setDeleted] = useState<{ theme: CustomTheme; at: number } | null>(null);
  // pictures of the themes, which stay when another project is opened
  const kept = useRef(new AssetStore()).current;
  const list = useRef(themes);
  const ready = useRef(false);
  const fail = useRef(onError);
  fail.current = onError;

  useEffect(() => {
    let live = true;
    window.api
      .loadThemes()
      .then(({ json, assets: files }) => {
        if (!live) return;
        for (const [name, bytes] of Object.entries(files)) kept.load(name, bytes);
        list.current = parseThemes(JSON.parse(json));
        ready.current = true;
        setThemes(list.current);
      })
      .catch(() => fail.current('Could not read your themes'));
    return () => {
      live = false;
    };
  }, [kept]);

  const write = useCallback(
    (next: CustomTheme[]): void => {
      // never over a list that has not been read
      if (!ready.current) return fail.current('Your themes are not loaded');
      list.current = next;
      setThemes(next);
      const used = new Set(next.flatMap((t) => (t.wallpaper ? [t.wallpaper.image] : [])));
      window.api.saveThemes({ json: JSON.stringify(next, null, 2), assets: kept.all(used) }).catch(() => fail.current('Could not save your themes'));
    },
    [kept],
  );

  /** The look of a project, with its wallpaper's picture copied among the themes'. */
  const taken = useCallback(
    (project: Project) => {
      const look = lookOf(project);
      const image = look.wallpaper?.image;
      if (image) for (const [name, bytes] of Object.entries(assets.all(new Set([image])))) kept.put(name, bytes);
      return look;
    },
    [assets, kept],
  );

  useEffect(() => {
    if (!deleted) return;
    const timer = window.setTimeout(() => setDeleted(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [deleted]);

  return {
    themes,
    urlOf: useCallback((a: string) => kept.urlOf(a), [kept]),
    add: (name, project) => {
      const given = name.trim().slice(0, NAME_LIMIT) || 'My theme';
      const theme: CustomTheme = { ...taken(project), id: `t${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, name: freeName(given, list.current) };
      write([...list.current, theme]);
      return theme;
    },
    update: (id, project) => {
      const look = taken(project);
      write(list.current.map((t) => (t.id === id ? { id, name: t.name, ...look } : t)));
    },
    apply: (draft, theme) => {
      const image = theme.wallpaper?.image;
      if (image) for (const [name, bytes] of Object.entries(kept.all(new Set([image])))) assets.put(name, bytes);
      applyTheme(draft, theme);
    },
    rename: (id, name) => {
      const next = name.trim().slice(0, NAME_LIMIT);
      if (next) write(list.current.map((t) => (t.id === id ? { ...t, name: next } : t)));
    },
    remove: (id) => {
      const at = list.current.findIndex((t) => t.id === id);
      if (at < 0) return;
      setDeleted({ theme: list.current[at], at });
      write(list.current.filter((t) => t.id !== id));
    },
    deleted: deleted?.theme ?? null,
    restore: () => {
      if (!deleted) return;
      write([...list.current.slice(0, deleted.at), deleted.theme, ...list.current.slice(deleted.at)]);
      setDeleted(null);
    },
  };
}
