/**
 * A PowerPoint file or a PDF, read and drawn by a hidden page (src/slides/page.ts, src/pdf/page.ts).
 * A slide is photographed from its page; a PDF page is drawn there as a picture. Nothing is
 * installed or started outside the app.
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
  /** How many pages the file has, when not all of them are read. */
  total?: number;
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

/** Runs a call in the page. What fails there comes back in words: errors do not cross over whole. */
async function ask(wc: Electron.WebContents, call: string): Promise<unknown> {
  const out = (await wc.executeJavaScript(`${call}.then((ok) => ({ ok }), (e) => ({ failed: String(e?.message ?? e) }))`)) as { ok?: unknown; failed?: string };
  if (out.failed !== undefined) throw new Error(out.failed);
  return out.ok;
}

const within = <T>(work: Promise<T>, what: string): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`${what} took too long`)), MOST_MS)));
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

export class SlideReader {
  private pdf = false;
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
    this.pdf = Buffer.from(this.bytes.subarray(0, 1024)).includes('%PDF-');
    // a .pptx is a zip file
    if (!this.pdf && !(this.bytes[0] === 0x50 && this.bytes[1] === 0x4b)) throw new Error('That file is not a PowerPoint file or a PDF');
    const wc = win.webContents;
    open.set(wc.id, this);
    const id = wc.id;
    win.on('closed', () => open.delete(id));
    wc.setAudioMuted(true);
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    await win.loadFile(path.join(root, 'dist', this.pdf ? 'pdf.html' : 'slides.html'));
    const found = (await within(ask(wc, 'window.slides.open()'), 'Reading the file')) as { width: number; height: number; total?: number; slides: SlideInfo[] };
    if (!found.slides.length) throw new Error(this.pdf ? 'That file has no pages' : 'That file has no slides');
    const total = found.total && found.total > found.slides.length ? found.total : undefined;
    if (this.pdf) return { slides: found.slides, total };
    // the page is as big as a slide and zoomed, so that text and charts are drawn sharp
    const zoom = SIDE / Math.max(found.width, found.height);
    this.size = { width: Math.round(found.width * zoom), height: Math.round(found.height * zoom) };
    win.setContentSize(this.size.width, this.size.height);
    wc.setZoomFactor(zoom);
    return { slides: found.slides };
  }

  /** Slide `n` (from 1) as a PNG. */
  picture(n: number): Promise<Uint8Array> {
    const next = this.queue.catch(() => {}).then(async () => {
      const wc = this.win?.webContents;
      if (!wc) throw new Error('The file was closed');
      const what = `${this.pdf ? 'Page' : 'Slide'} ${n}`;
      const drawn = (await within(ask(wc, `window.slides.draw(${Math.trunc(n) - 1})`), what)) as Uint8Array | undefined;
      if (this.pdf) return drawn!;
      let shot: NativeImage = await within(wc.capturePage(), what);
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
