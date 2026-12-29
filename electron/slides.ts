/**
 * A PowerPoint file, read and drawn: a hidden page does the work (src/slides/page.ts) and each slide
 * is photographed from it. Nothing is installed or started outside the app.
 */
import { BrowserWindow, ipcMain, session, type NativeImage } from 'electron';
import path from 'node:path';
import type { SlideInfo } from '../src/project/from-slides';

/** The longest side of a slide picture. */
const SIDE = 1920;
const PARTITION = 'slides';
/** A file or a slide that takes longer than this is stuck. */
const MOST_MS = 90_000;

export interface SlideDeck {
  slides: SlideInfo[];
  /** Size of the slide pictures. */
  width: number;
  height: number;
}

let prepared = false;

function prepare(): void {
  if (prepared) return;
  prepared = true;
  const ses = session.fromPartition(PARTITION);
  ses.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', (e) => e.preventDefault());
  // nothing a slide points at is fetched
  ses.webRequest.onBeforeRequest((details, done) => done({ cancel: !/^(file|data|blob|devtools):/i.test(details.url) }));
}

const open = new Map<number, SlideReader>();

ipcMain.handle('slides:file', (e) => open.get(e.sender.id)?.bytes);

const within = <T>(work: Promise<T>, what: string): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`${what} took too long`)), MOST_MS)));
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

export class SlideReader {
  private win: BrowserWindow | null = null;
  private size = { width: SIDE, height: 1080 };
  /** One slide at a time: they share the page. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly bytes: Uint8Array) {}

  async open(root: string): Promise<SlideDeck> {
    prepare();
    const win = new BrowserWindow({
      show: false,
      frame: false,
      useContentSize: true,
      width: SIDE,
      height: 1080,
      webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, backgroundThrottling: false, partition: PARTITION, preload: path.join(__dirname, 'slides-preload.cjs') },
    });
    this.win = win;
    const wc = win.webContents;
    open.set(wc.id, this);
    const id = wc.id;
    win.on('closed', () => open.delete(id));
    wc.setAudioMuted(true);
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    await win.loadFile(path.join(root, 'dist', 'slides.html'));
    const found = (await within(wc.executeJavaScript('window.slides.open()'), 'Reading the file')) as { width: number; height: number; slides: SlideInfo[] };
    if (!found.slides.length) throw new Error('That file has no slides');
    // the page is as big as a slide and zoomed, so that text and charts are drawn sharp
    const zoom = SIDE / Math.max(found.width, found.height);
    this.size = { width: Math.round(found.width * zoom), height: Math.round(found.height * zoom) };
    win.setContentSize(this.size.width, this.size.height);
    wc.setZoomFactor(zoom);
    return { slides: found.slides, ...this.size };
  }

  /** Slide `n` (from 1) as a PNG. */
  picture(n: number): Promise<Uint8Array> {
    const next = this.queue.catch(() => {}).then(async () => {
      const wc = this.win?.webContents;
      if (!wc) throw new Error('The file was closed');
      await within(wc.executeJavaScript(`window.slides.draw(${Math.trunc(n) - 1})`), `Slide ${n}`);
      let shot: NativeImage = await within(wc.capturePage(), `Slide ${n}`);
      if (shot.getSize().width !== this.size.width) shot = shot.resize({ width: this.size.width, quality: 'best' });
      return new Uint8Array(shot.toPNG());
    });
    this.queue = next;
    return next;
  }

  close(): void {
    this.win?.destroy();
    this.win = null;
  }
}
