/**
 * The presentation: a window of its own that takes a whole screen, the second one if there is one,
 * while the editor stays as it was.
 */
import { app, BrowserWindow, ipcMain, screen, type Display } from 'electron';
import path from 'node:path';

interface Show {
  spec: unknown;
  images: Record<string, Uint8Array>;
  /** The page to open on, from 0. */
  start: number;
}

let win: BrowserWindow | null = null;
let show: Show | null = null;

const displayOf = (w: BrowserWindow): Display => screen.getDisplayMatching(w.getBounds());

function close(): void {
  if (win && !win.isDestroyed()) win.close();
}

function open(editor: BrowserWindow, what: Show): void {
  show = what;
  if (win && !win.isDestroyed()) win.destroy();
  const own = displayOf(editor);
  const { bounds } = screen.getAllDisplays().find((d) => d.id !== own.id) ?? own;
  const shown = (win = new BrowserWindow({
    ...bounds,
    frame: false,
    fullscreen: true,
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    title: 'cards',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, backgroundThrottling: false },
  }));
  shown.setMenu(null);
  void shown.loadFile(path.join(app.getAppPath(), 'dist', 'present.html'));
  shown.focus();
  editor.once('closed', close);
  shown.on('closed', () => {
    editor.removeListener('closed', close);
    if (win !== shown) return;
    win = null;
    show = null;
    if (!editor.isDestroyed()) editor.focus();
  });
}

export function registerPresentation(): void {
  ipcMain.handle('present:start', (e, what: Show) => {
    const editor = BrowserWindow.fromWebContents(e.sender);
    if (editor) open(editor, what);
  });
  /** Only the presentation may read what it shows. */
  const own = (e: Electron.IpcMainInvokeEvent): boolean => !!win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.handle('present:data', (e) => (own(e) && show ? { ...show, screens: screen.getAllDisplays().length } : null));
  ipcMain.handle('present:exit', (e) => {
    if (own(e)) close();
  });
  ipcMain.handle('present:swap', (e) => {
    if (!own(e)) return;
    const all = screen.getAllDisplays();
    const at = all.findIndex((d) => d.id === displayOf(win!).id);
    const next = all[(at + 1) % all.length];
    win!.setFullScreen(false);
    win!.setBounds(next.bounds);
    win!.setFullScreen(true);
  });
}
