import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { FORMAT_SIZE, type Format } from '../src/engine/types';
import { readProject, writeProject } from './project-io';

interface ExportOptions {
  out: string;
  width: number;
  height: number;
  fps: number;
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
  return readProject(target);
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
  async (_e, o: { dir: string | null; saveAs: boolean; name: string; json: string; assets: Record<string, Uint8Array> }) => {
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
    writeProject(dir, o.json, o.assets);
    rememberProject(dir);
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

ipcMain.handle('export:start', (_e, o: ExportOptions) => {
  if (!ffmpegPath) throw new Error('ffmpeg binary not found');
  outPath = path.resolve(root, o.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  frameHashes = [];
  bytesWritten = 0;
  ffError = '';

  const args = [
    '-y', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${o.width}x${o.height}`, '-framerate', String(o.fps), '-i', '-',
    // GL readPixels is bottom-up; tag the conversion as BT.709 limited range.
    '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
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

ipcMain.handle('export:frame', async (_e, data: Uint8Array) => {
  if (!ff || ff.stdin.destroyed) throw new Error(`ffmpeg not running. ${ffError}`);
  const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  frameHashes.push(crypto.createHash('sha256').update(buf).digest('hex'));
  bytesWritten += buf.length;
  if (!ff.stdin.write(buf)) await once(ff.stdin, 'drain');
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

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
