import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { FORMAT_SIZE, type Format } from '../src/engine/types';
import { readProject, writeProject } from './project-io';
import { recordPage } from './capture';
import { addMedia, copyMedia, mediaAssumedMatrix, mediaFile, mediaHasSound, openMedia, registerMediaScheme, serveMedia } from './media';

interface ExportOptions {
  out: string;
  width: number;
  height: number;
  fps: number;
  videos: { asset: string; from: number; start: number; duration: number; fit: boolean }[];
  /** Length of the whole video. */
  seconds: number;
}

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

const exportArg = argValue('export') ?? null;
const argFormat: Format = argValue('format') === '16:9' ? '16:9' : '9:16';
const [argW, argH] = argValue('size')
  ? argValue('size')!.split('x').map(Number)
  : [FORMAT_SIZE[argFormat].width, FORMAT_SIZE[argFormat].height];
const argFps = Number(argValue('fps') ?? 30);
const stillsArg = argValue('stills') ?? null;
const projectArg = argValue('project') ?? null;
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
/** Saves in progress: the app waits for them before closing, since a video copy takes a while. */
let saving = 0;
let quitWanted = false;

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    useContentSize: true,
    title: 'cards',
    autoHideMenuBar: true,
    show: !exportArg && !stillsArg,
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
  void win.loadFile(path.join(root, 'dist', 'index.html'));
}

ipcMain.handle('app:args', () => ({
  export: exportArg,
  width: argW,
  height: argH,
  fps: argFps,
  stills: stillsArg,
  times: argTimes,
  faces: argFaces,
  project: projectArg,
}));

// ---- projects: a folder with project.json and assets/ -----------------------------------------
const stateFile = (): string => path.join(app.getPath('userData'), 'state.json');

function rememberProject(dir: string): void {
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ lastProject: dir }));
  } catch {
    /* not critical */
  }
}

ipcMain.handle('project:open', async (_e, dir: string | null) => {
  let target = dir;
  if (!target) {
    const r = await dialog.showOpenDialog({ title: 'Open project folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    target = r.filePaths[0];
  }
  target = path.resolve(root, target);
  if (!fs.existsSync(path.join(target, 'project.json'))) throw new Error(`No project.json in ${target}`);
  rememberProject(target);
  const { videos, ...project } = readProject(target);
  const media = (await Promise.all(videos.map((name) => openMedia(target, name)))).filter((m) => m !== null);
  return { ...project, media };
});

ipcMain.handle('media:add', (_e, file: string) => addMedia(file));

ipcMain.handle('site:record', (e, address: string, device: string) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  return win ? recordPage(win, String(address), device === 'browser' ? 'browser' : 'phone') : null;
});

ipcMain.handle('project:last', () => {
  try {
    const dir = (JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as { lastProject?: string }).lastProject;
    return dir && fs.existsSync(path.join(dir, 'project.json')) ? dir : null;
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
        title: 'Save project (creates a folder)',
        defaultPath: path.join(app.getPath('documents'), o.name.replace(/[^\w .-]+/g, '') || 'project'),
        buttonLabel: 'Create project folder',
      });
      if (r.canceled || !r.filePath) return null;
      dir = r.filePath;
    }
    saving++;
    try {
      await copyMedia(dir, o.media);
      writeProject(dir, o.json, o.assets);
      rememberProject(dir);
    } finally {
      saving--;
      if (!saving && quitWanted) setImmediate(() => app.quit());
    }
    return { dir };
  },
);

ipcMain.handle('export:pick', async (_e, suggested: string) => {
  const r = await dialog.showSaveDialog({
    title: 'Export MP4',
    defaultPath: path.join(app.getPath('videos'), suggested),
    filters: [{ name: 'MP4 video', extensions: ['mp4'] }],
  });
  return r.canceled || !r.filePath ? null : r.filePath;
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
  return dir;
});

ipcMain.handle('png:write', (_e, name: string, png: Uint8Array) => {
  if (!pngDir) throw new Error('PNG export not started');
  fs.writeFileSync(path.join(pngDir, path.basename(name)), Buffer.from(png.buffer, png.byteOffset, png.byteLength));
});

ipcMain.handle('still:save', (_e, name: string, png: Uint8Array) => {
  if (!stillsArg) throw new Error('not capturing stills');
  const dir = path.resolve(root, stillsArg);
  const file = path.resolve(dir, path.basename(name)); // basename: never write outside the folder
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, Buffer.from(png.buffer, png.byteOffset, png.byteLength));
});

/** ffmpeg arguments that lay the videos over the frames from the app, and mix in their sound. */
function videoArgs(o: ExportOptions, frames: string): { inputs: string[]; args: string[] } {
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
    const source = `[${k}:v]${matrix ? `setparams=colorspace=${matrix},` : ''}fps=${fps}`;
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
  const heard = videos.flatMap((v, i) => (mediaHasSound(v.asset) ? [{ ...v, k: i + 1 }] : []));
  const maps = ['-map', `[base${videos.length}]`];
  if (heard.length) {
    graph.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${o.seconds}[silence]`);
    for (const v of heard) {
      const ms = Math.round(v.start * 1000);
      graph.push(`[${v.k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=${v.duration},asetpts=PTS-STARTPTS,adelay=${ms}|${ms}[a${v.k}]`);
    }
    graph.push(`[silence]${heard.map((v) => `[a${v.k}]`).join('')}amix=inputs=${heard.length + 1}:duration=first:normalize=0[sound]`);
    maps.push('-map', '[sound]', '-c:a', 'aac', '-b:a', '192k');
  }
  // only the part that plays is read from each file
  return { inputs: videos.flatMap((v) => ['-ss', String(v.from), '-t', String(v.duration), '-i', v.file]), args: ['-filter_complex', graph.join(';'), ...maps] };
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
  const videos = o.videos.length ? videoArgs(o, frames) : null;
  const args = [
    '-y', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${o.width}x${o.height}`, '-framerate', String(o.fps), '-i', '-',
    ...(videos ? [...videos.inputs, ...videos.args] : ['-vf', frames]),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-movflags', '+faststart',
    outPath,
  ];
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
  // a copy: the bytes may be written again, and must stay as they are until ffmpeg has taken them
  lastFrame = Buffer.from(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  lastHash = crypto.createHash('sha256').update(lastFrame).digest('hex');
  await writeFrame(lastFrame, lastHash);
});

ipcMain.handle('export:repeat', async () => {
  if (!lastFrame) throw new Error('no frame to repeat');
  await writeFrame(lastFrame, lastHash);
});

ipcMain.handle('export:end', async () => {
  if (!ff || !ffExit) throw new Error('export not started');
  ff.stdin.end();
  const code = await ffExit;
  if (code !== 0) throw new Error(`ffmpeg exited with ${code}: ${ffError}`);
  const digest = crypto.createHash('sha256').update(frameHashes.join('')).digest('hex');
  const result = { frames: frameHashes.length, digest, bytes: fs.statSync(outPath).size };
  fs.writeFileSync(`${outPath}.frames.json`, JSON.stringify({ ...result, hashes: frameHashes }, null, 1));
  ff = null;
  return result;
});

ipcMain.handle('app:quit', (_e, code: number, message: string) => {
  console.log(`[export] ${code === 0 ? 'ok' : 'FAILED'} ${message}`);
  app.exit(code);
});

registerMediaScheme();
void app.whenReady().then(() => {
  serveMedia();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', (e) => {
  if (!saving) return;
  e.preventDefault();
  quitWanted = true;
});
