/**
 * The splash: a window with no frame over nothing, up while the app loads and gone when the editor
 * has its first cards drawn. The same window, without the progress, is what "cards" in the top bar
 * shows.
 */
import { app, BrowserWindow } from 'electron';
import path from 'node:path';

/** If the editor never says it is ready, it is shown anyway after this long. */
const LONGEST = 20_000;

let loading: BrowserWindow | null = null;
let about: BrowserWindow | null = null;
let at = { text: 'Starting…', done: 0.08 };
let reveal: (() => void) | null = null;

function splashWindow(query: Record<string, string>, parent?: BrowserWindow): BrowserWindow {
  const win = new BrowserWindow({
    width: 720,
    height: 450,
    useContentSize: true,
    parent,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    center: true,
    show: false,
    title: 'cards',
    backgroundColor: '#17181b',
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  void win.loadFile(path.join(app.getAppPath(), 'dist', 'splash.html'), { query: { version: app.getVersion(), ...query } });
  return win;
}

const paint = (): void => {
  if (loading && !loading.isDestroyed()) void loading.webContents.executeJavaScript(`window.step?.(${JSON.stringify(at.text)}, ${Number(at.done)})`).catch(() => {});
};

/** Puts the splash up and keeps `main`, created hidden, until the editor is ready. */
export function startSplash(main: BrowserWindow): void {
  const win = (loading = splashWindow({}));
  let shown = false;
  win.once('ready-to-show', () => {
    if (!shown && !win.isDestroyed()) win.show();
  });
  win.webContents.on('did-finish-load', paint);
  win.on('closed', () => (loading = null));
  const show = (): void => {
    if (shown) return;
    shown = true;
    reveal = null;
    clearTimeout(timer);
    if (!main.isDestroyed()) main.show();
    if (!win.isDestroyed()) win.destroy();
  };
  const timer = setTimeout(show, LONGEST);
  reveal = show;
  // an editor that cannot load or has stopped is shown as it is
  main.webContents.once('did-fail-load', show);
  main.webContents.once('render-process-gone', show);
  main.once('closed', show);
}

export function splashStep(text: string, done: number): void {
  at = { text, done };
  paint();
}

export function splashDone(): void {
  reveal?.();
}

/** The splash again, over the editor: a click or a key closes it, and so does going elsewhere. */
export function showAbout(parent: BrowserWindow): void {
  if (about && !about.isDestroyed()) return about.focus();
  const win = (about = splashWindow({ about: '1' }, parent));
  win.once('ready-to-show', () => win.show());
  win.on('blur', () => {
    if (!win.isDestroyed()) win.close();
  });
  win.on('closed', () => (about = null));
}
