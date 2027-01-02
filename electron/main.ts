import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { FORMAT_SIZE, type Format } from '../src/engine/types';
import { isProjectFile, PROJECT_EXT, readProjectFile, workDirFor, writeProjectFile } from './project-file';
import { readProject, writeProject, type OpenedProject } from './project-io';
import type { MediaInfo } from '../src/project/media';
import { readThemes, writeThemes, type ThemeFiles } from './themes';
import { AgentWatch } from './agent-watch';
import { recordPage } from './capture';
import { setGifLength } from './gif-timing';
import { SlideReader } from './slides';
import { showAbout, splashDone, splashStep, startSplash } from './splash';
import { registerPresentation } from './present';
import { fontFaces, pageHtml } from './page';
import { CARD_FAMILIES } from '../src/cards/collectible/fonts';
import { POSTER_FAMILIES } from '../src/cards/poster-fonts';
import type { PageData } from '../src/player/data';
import { addMedia, copyMedia, mediaAssumedMatrix, mediaFile, mediaHasSound, openMedia, registerMediaScheme, serveMedia } from './media';

interface ExportOptions {
  out: string;
  width: number;
  height: number;
  fps: number;
  videos: { asset: string; from: number; start: number; duration: number; fit: boolean }[];
  /** Length of the whole video. */
  seconds: number;
  /** The sound of an opening's video, whose picture the app draws itself. */
  sound?: { asset: string; duration: number; fade: number };
  /** Write a GIF instead of an MP4; `alpha` when the frames have see-through parts. */
  gif?: { alpha: boolean };
}

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

const exportArg = argValue('export') ?? null;
/** `--gif=<path> [--pick=2,3]` (one number: that card alone) and `--html=<path>`. */
const gifArg = argValue('gif') ?? null;
const htmlArg = argValue('html') ?? null;
const argFormat: Format = (['16:9', '4:5'] as const).find((f) => f === argValue('format')) ?? '9:16';
const [argW, argH] = argValue('size')
  ? argValue('size')!.split('x').map(Number)
  : [FORMAT_SIZE[argFormat].width, FORMAT_SIZE[argFormat].height];
const argFps = Number(argValue('fps') ?? 30);
const stillsArg = argValue('stills') ?? null;
const previewArg = argValue('preview') ?? null;
const pngsArg = argValue('pngs') ?? null;
/** With `--pngs`: each picture as on screen, words around the card included. */
const captionsArg = process.argv.includes('--captions');
const projectArg = argValue('project') ?? null;
/** `--import=<file> --into=<folder>`: what a PowerPoint file or a PDF holds, and a picture of each slide or page. */
const importArg = argValue('import') ?? null;
/** `--shot=<png>`: open the real window, wait for the first render, save a screenshot, quit. */
const shotArg = argValue('shot') ?? null;
const numList = (name: string): number[] =>
  (argValue(name) ?? '').split(',').filter((s) => s !== '').map(Number);
const argTimes = numList('times');
const argFaces = numList('faces');
const root = app.getAppPath();

let ff: ChildProcessWithoutNullStreams | null = null;
let ffExit: Promise<number> | null = null;
let ffError = '';
let frameHashes: string[] = [];
let outPath = '';
let bytesWritten = 0;
let lastFrame: Buffer | null = null;
let lastHash = '';
/** Frame rate of the GIF being written; 0 while writing an MP4. */
let gifFps = 0;
/** Saves in progress: the app waits for them before closing, since a video copy takes a while. */
let saving = 0;
let quitWanted = false;

function createWindow(): void {
  const unseen = !!(exportArg || stillsArg || previewArg || pngsArg || gifArg || htmlArg);
  // a window someone waits for: the splash stands in for it until it has something to show
  const splashed = !unseen && !shotArg;
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    useContentSize: true,
    title: 'cards',
    autoHideMenuBar: true,
    show: !unseen && !splashed,
    backgroundColor: '#1a1a1a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });
  win.webContents.on('will-prevent-unload', (e) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Discard changes', 'Keep editing'],
      defaultId: 1,
      cancelId: 1,
      message: 'This project has unsaved changes.',
    });
    if (choice === 0) e.preventDefault(); // ignore the page's objection and close
  });
  // the page that draws slides is not a window of its own to keep the app open for
  win.on('closed', () => {
    slideReader?.close();
    slideReader = null;
  });
  if (shotArg) {
    const delay = Number(argValue('shot-delay') ?? 4000);
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void win.webContents.capturePage().then((img) => {
          fs.mkdirSync(path.dirname(path.resolve(root, shotArg)), { recursive: true });
          fs.writeFileSync(path.resolve(root, shotArg), img.toPNG());
          console.log(`[shot] ${shotArg}`);
          app.exit(0);
        });
      }, delay);
    });
  }
  if (splashed) startSplash(win);
  void win.loadFile(path.join(root, 'dist', 'index.html'));
  // an export run without a window has nothing to show a turn in, and opens no project to edit
  if (!exportArg && !stillsArg && !previewArg && !pngsArg && !gifArg && !htmlArg && !shotArg) {
    const tell = (channel: string, value: unknown): void => {
      if (!win.isDestroyed()) win.webContents.send(channel, value);
    };
    agents = new AgentWatch(
      app.getPath('userData'),
      app.getPath('documents'),
      (event) => tell('agent:event', event),
      (info) => tell('agent:info', info),
      path.join(__dirname, 'mcp.cjs'),
    );
    win.on('closed', () => {
      agents?.close();
      agents = null;
    });
  }
}

ipcMain.handle('app:loading', (_e, text: string, done: number) => splashStep(String(text), Number(done)));
ipcMain.handle('app:ready', () => splashDone());
ipcMain.handle('app:about', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) showAbout(win);
});

ipcMain.handle('app:args', () => ({
  export: exportArg,
  gif: gifArg,
  html: htmlArg,
  pick: numList('pick'),
  width: argW,
  height: argH,
  fps: argFps,
  stills: stillsArg,
  preview: previewArg,
  pngs: pngsArg,
  captions: captionsArg,
  ends: (argValue('ends') ?? '').split(',').filter((e) => e === 'opening' || e === 'closing'),
  colors: argValue('colors') ?? null,
  times: argTimes,
  faces: argFaces,
  project: projectArg,
}));

// ---- projects: one .cards file, or (as saved before) a folder with project.json and assets/ -----
/** Where the videos of project files are unpacked to and played from. */
const workRoot = (): string => path.join(app.getPath('userData'), 'projects');
/** A project that is still there: its file, or a folder with a project.json. */
const isProject = (p: string): boolean => fs.existsSync(isProjectFile(p) ? p : path.join(p, 'project.json'));

const stateFile = (): string => path.join(app.getPath('userData'), 'state.json');

function rememberProject(dir: string): void {
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ lastProject: dir }));
  } catch {
    /* not critical */
  }
}

/** Turns with an agent's server; only with a window to show them in. */
let agents: AgentWatch | null = null;

async function openFrom(target: string): Promise<OpenedProject & { media: MediaInfo[] }> {
  const work = isProjectFile(target) ? workDirFor(workRoot(), target) : target;
  const { videos, ...project } = isProjectFile(target) ? await readProjectFile(target, work) : readProject(target);
  const media = (await Promise.all(videos.map((name) => openMedia(work, name)))).filter((m) => m !== null);
  return { ...project, videos, media };
}

/** The open project as an agent left it: read again, with nothing else changed. */
ipcMain.handle('project:reload', (_e, dir: string) => openFrom(dir));
ipcMain.handle('agent:watch', (_e, dir: string | null) => agents?.watch(dir));
ipcMain.handle('agent:ack', (_e, token: string, ok: boolean) => agents?.ack(token, ok));
ipcMain.handle('agent:take', () => agents?.take());
ipcMain.handle('agent:resume', () => agents?.resume());
ipcMain.handle('agents:info', () => agents?.info() ?? null);
ipcMain.handle('agents:default', () => agents?.choose(null) ?? null);
ipcMain.handle('agents:choose', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!agents || !win) return null;
  const r = await dialog.showOpenDialog(win, { title: 'Choose the folder for agents', defaultPath: agents.info().folder, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled || !r.filePaths[0] ? agents.info() : agents.choose(r.filePaths[0]);
});

ipcMain.handle('project:open', async (_e, dir: string | null) => {
  let target = dir;
  if (!target) {
    const r = await dialog.showOpenDialog({
      title: 'Open project (a .cards file, or project.json inside a project folder)',
      properties: ['openFile'],
      filters: [{ name: 'cards project', extensions: [PROJECT_EXT, 'json'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    target = r.filePaths[0];
  }
  target = path.resolve(root, target);
  if (path.basename(target) === 'project.json') target = path.dirname(target);
  if (!isProject(target)) {
    const folder = fs.existsSync(target) && fs.statSync(target).isDirectory();
    throw new Error(folder ? 'That folder has no project in it' : 'That file is not a cards project');
  }
  const opened = await openFrom(target);
  rememberProject(target);
  // opening a project again lets an agent the user had stopped go on
  agents?.resume(target);
  return opened;
});

ipcMain.handle('media:add', (_e, file: string) => addMedia(file));

// ---- PowerPoint and PDF: one file open at a time, read and drawn by a hidden page -----------------
let slideReader: SlideReader | null = null;

ipcMain.handle('import:open', async (_e, bytes: Uint8Array) => {
  slideReader?.close();
  const reader = (slideReader = new SlideReader(bytes));
  try {
    return await reader.open(root);
  } catch (err) {
    reader.close();
    throw err;
  }
});
ipcMain.handle('import:picture', (_e, n: number) => {
  if (!slideReader) throw new Error('The file was closed');
  return slideReader.picture(n);
});
ipcMain.handle('import:close', () => {
  slideReader?.close();
  slideReader = null;
});

/** For the MCP server: `slides.json` and the pictures, written to `--into`. */
async function readDocument(file: string, into: string): Promise<void> {
  const reader = new SlideReader(new Uint8Array(fs.readFileSync(path.resolve(root, file))));
  try {
    const dir = path.resolve(root, into);
    fs.mkdirSync(dir, { recursive: true });
    const deck = await reader.open(root);
    const slides = [];
    for (const s of deck.slides) {
      const picture = `slide-${s.n}.png`;
      fs.writeFileSync(path.join(dir, picture), await reader.picture(s.n));
      const pictures = s.pictures.map((p, i) => {
        const name = `image-${s.n}-${i + 1}${path.extname(p.name).toLowerCase()}`;
        fs.writeFileSync(path.join(dir, name), p.bytes);
        return { name: p.name, file: name };
      });
      slides.push({ ...s, pictures, picture });
    }
    fs.writeFileSync(path.join(dir, 'slides.json'), JSON.stringify({ slides, total: deck.total }));
    console.log(`[export] ok ${JSON.stringify({ slides: slides.length })}`);
    app.exit(0);
  } catch (err) {
    console.log(`[export] FAILED ${err instanceof Error ? err.message : String(err)}`);
    app.exit(1);
  }
}

ipcMain.handle('site:record', (e, address: string, device: string) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  return win ? recordPage(win, String(address), device === 'browser' ? 'browser' : 'phone') : null;
});

const themesDir = (): string => path.join(app.getPath('userData'), 'themes');
ipcMain.handle('themes:load', () => readThemes(themesDir()));
ipcMain.handle('themes:save', (_e, files: ThemeFiles) => writeThemes(themesDir(), files));

ipcMain.handle('project:last', () => {
  try {
    const dir = (JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as { lastProject?: string }).lastProject;
    return dir && isProject(dir) ? dir : null;
  } catch {
    return null;
  }
});

ipcMain.handle(
  'project:save',
  async (_e, o: { dir: string | null; saveAs: boolean; name: string; json: string; assets: Record<string, Uint8Array>; media: string[] }) => {
    let dir = o.saveAs ? null : o.dir;
    if (!dir) {
      const r = await dialog.showSaveDialog({
        title: 'Save project',
        defaultPath: path.join(app.getPath('documents'), `${o.name.replace(/[^\w .-]+/g, '') || 'project'}.${PROJECT_EXT}`),
        filters: [{ name: 'cards project', extensions: [PROJECT_EXT] }],
      });
      if (r.canceled || !r.filePath) return null;
      dir = isProjectFile(r.filePath) ? r.filePath : `${r.filePath}.${PROJECT_EXT}`;
    }
    if (agents?.barred(dir)) throw new Error('An agent is editing this project. Wait for it to finish, or take over.');
    saving++;
    try {
      if (isProjectFile(dir)) {
        const work = workDirFor(workRoot(), dir);
        await copyMedia(work, o.media);
        const videos = o.media.flatMap((name) => {
          // one that could not be read still has its copy in the work folder, and stays in the file
          const file = [mediaFile(name), path.join(work, name)].find((f) => f && fs.existsSync(f));
          return file ? [{ name, path: file }] : [];
        });
        await writeProjectFile(dir, o.json, o.assets, videos);
      } else {
        await copyMedia(dir, o.media);
        writeProject(dir, o.json, o.assets);
      }
      rememberProject(dir);
    } finally {
      saving--;
      if (!saving && quitWanted) setImmediate(() => app.quit());
    }
    return { dir };
  },
);

const EXPORTS: Record<string, { title: string; name: string; folder: 'videos' | 'pictures' | 'documents' }> = {
  mp4: { title: 'Export MP4', name: 'MP4 video', folder: 'videos' },
  gif: { title: 'Export GIF', name: 'GIF', folder: 'pictures' },
  html: { title: 'Export web page', name: 'Web page', folder: 'documents' },
};

ipcMain.handle('export:pick', async (_e, suggested: string) => {
  const ext = path.extname(suggested).slice(1);
  const kind = EXPORTS[ext] ?? EXPORTS.mp4;
  const r = await dialog.showSaveDialog({
    title: kind.title,
    defaultPath: path.join(app.getPath(kind.folder), suggested),
    filters: [{ name: kind.name, extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return null;
  return r.filePath.toLowerCase().endsWith(`.${ext}`) ? r.filePath : `${r.filePath}.${ext}`;
});

/** Writes the exported web page: the page's script and the app's fonts, with the deck and its assets inside. */
ipcMain.handle('html:save', async (_e, o: { out: string; title: string; spec: PageData['spec']; images: Record<string, Uint8Array>; videos: string[] }) => {
  const out = path.resolve(root, o.out);
  const fonts = o.spec.fonts;
  const families = [fonts?.title ?? 'Figtree', fonts?.body ?? 'Figtree', 'Gelasio', 'Cascadia Mono'];
  // collectible cards and posters are set in their own lettering, in the cells of a grid card too
  const drawn = o.spec.cards.flatMap((c) => [c.type, ...((c.data.linked as { type: string }[] | undefined) ?? []).map((l) => l.type)]);
  if (drawn.includes('collectible')) families.push(...CARD_FAMILIES);
  if (drawn.includes('poster')) families.push(...POSTER_FAMILIES);
  const assets = [
    ...Object.entries(o.images).map(([name, b]) => ({ name, bytes: Buffer.from(b.buffer, b.byteOffset, b.byteLength) })),
    ...o.videos.map((name) => {
      const file = mediaFile(name);
      if (!file || !fs.existsSync(file)) throw new Error(`Video not found: ${name}`);
      return { name, bytes: fs.readFileSync(file) };
    }),
  ];
  const built = (f: string): string => fs.readFileSync(path.join(root, 'dist-electron', f), 'utf8');
  const html = pageHtml({
    title: o.title,
    spec: o.spec,
    assets,
    script: built('player.js'),
    style: `${fontFaces(path.join(root, 'dist', 'assets'), [...new Set(families)])}\n${built('player.css')}`,
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(`${out}.tmp`, html);
  fs.renameSync(`${out}.tmp`, out);
  exported.add(out);
  return { bytes: Buffer.byteLength(html) };
});

// PNG export writes into a new folder inside the one the person picks, so nothing is overwritten.
let pngDir: string | null = null;

ipcMain.handle('png:pick', async (_e, name: string) => {
  const r = await dialog.showOpenDialog({
    title: 'Choose where to put the PNG folder',
    defaultPath: app.getPath('pictures'),
    buttonLabel: 'Export here',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const base = path.join(r.filePaths[0], path.basename(name));
  let dir = base;
  for (let n = 2; fs.existsSync(dir); n++) dir = `${base}-${n}`;
  fs.mkdirSync(dir, { recursive: true });
  pngDir = dir;
  exported.add(dir);
  return dir;
});

ipcMain.handle('png:write', (_e, name: string, png: Uint8Array) => {
  if (!pngDir) throw new Error('PNG export not started');
  fs.writeFileSync(path.join(pngDir, path.basename(name)), Buffer.from(png.buffer, png.byteOffset, png.byteLength));
});

ipcMain.handle('still:save', (_e, name: string, png: Uint8Array) => {
  const into = stillsArg ?? previewArg ?? pngsArg;
  if (!into) throw new Error('not capturing stills');
  const dir = path.resolve(root, into);
  const file = path.resolve(dir, path.basename(name)); // basename: never write outside the folder
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, Buffer.from(png.buffer, png.byteOffset, png.byteLength));
});

/** The opening's sound, when the file written has sound and its video does. */
function openingSound(o: ExportOptions): { file: string; duration: number; fade: number } | null {
  if (o.gif || !o.sound || !mediaHasSound(o.sound.asset)) return null;
  const file = mediaFile(o.sound.asset);
  return file && fs.existsSync(file) ? { ...o.sound, file } : null;
}

/** ffmpeg arguments that lay the videos over the frames from the app, and mix in their sound. */
function videoArgs(o: ExportOptions, frames: string): { inputs: string[]; graph: string[]; picture: string; args: string[] } {
  const { width: W, height: H, fps } = o;
  const videos = o.videos.map((v) => {
    const file = mediaFile(v.asset);
    if (!file || !fs.existsSync(file)) throw new Error(`Video not found: ${v.asset}`);
    return { ...v, file };
  });
  const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2);
  // the same colors as the page shows, also for a file that does not say how they are coded
  const to709 = 'out_color_matrix=bt709:out_range=tv';
  const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase:${to709},crop=${W}:${H}`;
  const graph = [`[0:v]${frames}[base0]`];
  videos.forEach((v, i) => {
    const k = i + 1;
    const late = `setpts=PTS-STARTPTS+${v.start}/TB`;
    const matrix = mediaAssumedMatrix(v.asset);
    // counted from where the part begins, so that a picture track that starts late stays late
    const source = `[${k}:v]${matrix ? `setparams=colorspace=${matrix},` : ''}fps=${fps}:start_time=0`;
    if (v.fit) {
      // the whole picture, over a small blurred and darkened copy of itself stretched to the frame
      const [w, h] = [even(W / 24), even(H / 24)];
      graph.push(
        `${source},split[b${k}][f${k}]`,
        `[b${k}]scale=${w}:${h}:force_original_aspect_ratio=increase:${to709},crop=${w}:${h},boxblur=1,scale=${W}:${H}:flags=bicubic,lutyuv=y=(val-16)*0.4+16:u=(val-128)*0.4+128:v=(val-128)*0.4+128[bg${k}]`,
        `[f${k}]scale=${W}:${H}:force_original_aspect_ratio=decrease:force_divisible_by=2:${to709}[fg${k}]`,
        `[bg${k}][fg${k}]overlay=(W-w)/2:(H-h)/2,format=yuv420p,setsar=1,${late}[v${k}]`,
      );
    } else graph.push(`${source},${cover},format=yuv420p,setsar=1,${late}[v${k}]`);
    // half a frame short, so that the frame after the last one is the app's again
    graph.push(`[base${i}][v${k}]overlay=enable='between(t,${v.start},${v.start + Math.floor(v.duration * fps) / fps - 0.5 / fps})':eof_action=repeat[base${k}]`);
  });
  const heard = o.gif ? [] : videos.flatMap((v, i) => (mediaHasSound(v.asset) ? [{ ...v, k: i + 1 }] : []));
  const opening = openingSound(o);
  const maps = [];
  if (heard.length || opening) {
    graph.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${o.seconds}[silence]`);
    for (const v of heard) {
      const ms = Math.round(v.start * 1000);
      // a sound track that starts after the picture (screen recordings often do) gets silence first:
      // restarting its clock instead would play it early
      graph.push(`[${v.k}:a]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,atrim=duration=${v.duration},adelay=${ms}|${ms}[a${v.k}]`);
    }
    const labels = heard.map((v) => `[a${v.k}]`);
    if (opening) {
      const { duration, fade } = opening;
      graph.push(`[${videos.length + 1}:a]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,atrim=duration=${duration},afade=t=out:st=${Math.max(0, duration - fade)}:d=${fade}[opening]`);
      labels.push('[opening]');
    }
    graph.push(`[silence]${labels.join('')}amix=inputs=${labels.length + 1}:duration=first:normalize=0[sound]`);
    maps.push('-map', '[sound]', '-c:a', 'aac', '-b:a', '192k');
  }
  // only the part that plays is read from each file
  const inputs = videos.flatMap((v) => ['-ss', String(v.from), '-t', String(v.duration), '-i', v.file]);
  if (opening) inputs.push('-stream_loop', '-1', '-t', String(opening.duration), '-i', opening.file);
  return { inputs, graph, picture: `[base${videos.length}]`, args: maps };
}

/**
 * The last steps of a GIF: repeated frames left out, one palette for the whole loop, then the frames
 * drawn with it. Cards are flat color, which stays clean and small without dithering; video does not.
 */
function gifSteps(from: string, alpha: boolean, video: boolean): string[] {
  return [
    `${from}mpdecimate=max=0:hi=1:lo=1:frac=0,split[all][use]`,
    `[all]palettegen=stats_mode=full${alpha ? ':reserve_transparent=1' : ''}[palette]`,
    `[use][palette]paletteuse=dither=${video ? 'bayer:bayer_scale=3' : 'none'}${alpha ? ':alpha_threshold=128' : ':diff_mode=rectangle'}[gif]`,
  ];
}

ipcMain.handle('export:start', async (_e, o: ExportOptions) => {
  if (!ffmpegPath) throw new Error('ffmpeg binary not found');
  outPath = path.resolve(root, o.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  frameHashes = [];
  bytesWritten = 0;
  ffError = '';
  lastFrame = null;

  // GL readPixels is bottom-up; tag the conversion as BT.709 limited range.
  const frames = 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p';
  const videos = o.videos.length || openingSound(o) ? videoArgs(o, frames) : null;
  const input = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${o.width}x${o.height}`, '-framerate', String(o.fps), '-i', '-'];
  let args: string[];
  if (o.gif) {
    // with videos the frames go through the same steps as for MP4, then back to the page's colors
    const graph = videos
      ? [...videos.graph, `${videos.picture}scale=in_color_matrix=bt709:in_range=tv,format=rgb24[flat]`, ...gifSteps('[flat]', false, true)]
      : ['[0:v]vflip[flat]', ...gifSteps('[flat]', o.gif.alpha, false)];
    args = [...input, ...(videos?.inputs ?? []), '-filter_complex', graph.join(';'), '-map', '[gif]', '-fps_mode', 'vfr', ...(o.gif.alpha ? ['-gifflags', '-offsetting-transdiff'] : []), '-loop', '0', '-f', 'gif', partPath()];
  } else {
    args = [
      ...input,
      ...(videos ? [...videos.inputs, '-filter_complex', videos.graph.join(';'), '-map', videos.picture, ...videos.args] : ['-vf', frames]),
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-movflags', '+faststart',
      '-f', 'mp4', partPath(),
    ];
  }
  gifFps = o.gif ? o.fps : 0;
  const proc = spawn(ffmpegPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  proc.stdout.resume();
  proc.stderr.on('data', (d: Buffer) => (ffError += d.toString()));
  proc.stdin.on('error', (e) => (ffError += `stdin: ${String(e)}\n`));
  ffExit = new Promise((resolve) => proc.on('close', (code) => resolve(code ?? -1)));
  ff = proc;
});

async function writeFrame(buf: Buffer, hash: string): Promise<void> {
  if (!ff || ff.stdin.destroyed) throw new Error(`ffmpeg not running. ${ffError}`);
  frameHashes.push(hash);
  bytesWritten += buf.length;
  if (!ff.stdin.write(buf)) await once(ff.stdin, 'drain');
}

ipcMain.handle('export:frame', async (_e, data: Uint8Array) => {
  // the bytes arrive as this process's own copy, so they stay as they are until ffmpeg has taken them
  lastFrame = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  lastHash = crypto.createHash('sha256').update(lastFrame).digest('hex');
  await writeFrame(lastFrame, lastHash);
});

ipcMain.handle('export:repeat', async () => {
  if (!lastFrame) throw new Error('no frame to repeat');
  await writeFrame(lastFrame, lastHash);
});

/** ffmpeg writes beside the chosen file, which is only replaced once the export is complete. */
const partPath = (): string => `${outPath}.part`;

/** Stops an export that did not finish, and removes what it had written. */
function abortExport(): void {
  if (!ff) return;
  const proc = ff;
  ff = null;
  proc.stdin.destroy();
  proc.kill('SIGKILL');
  try {
    fs.rmSync(partPath(), { force: true });
  } catch {
    /* still held by ffmpeg on Windows: removed by the abort that waits for it */
  }
}

/** Files and folders this session exported: the only ones the app may show in their folder. */
const exported = new Set<string>();

ipcMain.handle('export:reveal', (_e, target: string) => {
  const at = path.resolve(root, target);
  if (exported.has(at) && fs.existsSync(at)) shell.showItemInFolder(at);
  else throw new Error('That export is no longer there');
});

ipcMain.handle('export:abort', async () => {
  if (!ff) return;
  const done = ffExit;
  abortExport();
  await done;
  fs.rmSync(partPath(), { force: true });
});

ipcMain.handle('export:end', async () => {
  if (!ff || !ffExit) throw new Error('export not started');
  ff.stdin.end();
  const code = await ffExit;
  if (code !== 0) throw new Error(`ffmpeg exited with ${code}: ${ffError}`);
  if (gifFps) {
    const gif = fs.readFileSync(partPath());
    setGifLength(gif, Math.round((frameHashes.length * 100) / gifFps));
    fs.writeFileSync(partPath(), gif);
  }
  fs.renameSync(partPath(), outPath);
  exported.add(outPath);
  const digest = crypto.createHash('sha256').update(frameHashes.join('')).digest('hex');
  const result = { frames: frameHashes.length, digest, bytes: fs.statSync(outPath).size };
  if (!gifFps) fs.writeFileSync(`${outPath}.frames.json`, JSON.stringify({ ...result, hashes: frameHashes }, null, 1));
  ff = null;
  return result;
});

ipcMain.handle('app:quit', (_e, code: number, message: string) => {
  console.log(`[export] ${code === 0 ? 'ok' : 'FAILED'} ${message}`);
  app.exit(code);
});

registerMediaScheme();
registerPresentation();
void app.whenReady().then(() => {
  serveMedia();
  if (importArg) void readDocument(importArg, argValue('into') ?? '');
  else createWindow();
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', (e) => {
  abortExport(); // closing in the middle of an export
  if (!saving) return;
  e.preventDefault();
  quitWanted = true;
});
