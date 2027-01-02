/**
 * The video of a project and pictures of its cards, made by the app itself in a window nobody sees:
 * the same code as in the app, so they match it. The app may be open or closed; these runs keep to
 * data folders of their own and do not touch what the open one remembers.
 *
 * CARDS_ELECTRON_FLAGS  extra switches for that run (a computer without a graphics card)
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Refusal } from './store';

/** How long one call waits before it answers "still rendering": agents give up on a silent tool. */
const WAIT_MS = Number(process.env.CARDS_RENDER_WAIT_MS) || 45_000;
/** A render that takes longer than this is stuck. */
const MOST_MS = 30 * 60_000;
/** Pictures take seconds. */
const PICTURES_MS = 90_000;
/** Every slide or page of a long file is drawn before the answer. */
const SLIDES_MS = 10 * 60_000;

/** A card by its number from 1, or one of the two ends of the video. */
export type Part = number | 'opening' | 'closing';

export interface Pictured {
  card: Part;
  png: Buffer;
  cut: string[];
  /** What of a card is hard to read on a phone (app/review.ts). */
  warnings?: unknown[];
  /** An end that is turned off in the project. */
  hidden?: boolean;
}

export type Rendered = { state: 'done'; file: string; seconds: number; bytes: number } | { state: 'rendering'; file: string; note: string };

interface Job {
  project: string;
  file: string;
  process: ChildProcess;
  done: Promise<Rendered>;
  over: boolean;
}

/** The repository the server was built in: it is in `dist-electron`. */
const root = (): string => path.resolve(__dirname, '..');

function electron(): string {
  const missing = 'The app is not set up to render on this computer. Run "npm install" and "npm run build" in its folder.';
  if (!fs.existsSync(path.join(root(), 'dist', 'index.html')) || !fs.existsSync(path.join(root(), 'dist-electron', 'main.cjs'))) throw new Refusal(missing);
  try {
    // outside Electron this module is the path of its program; without it installed, asking would download it
    if (!fs.existsSync(path.join(path.dirname(require.resolve('electron')), 'path.txt'))) throw new Refusal(missing);
    return require('electron') as unknown as string;
  } catch {
    throw new Refusal(missing);
  }
}

/** `name` as part of a file name: no folders, nothing a file system refuses. */
const cleanName = (name: string, or: string): string => name.replace(/[^\p{L}\p{N} _.-]+/gu, '').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60) || or;

/** `name` as a new .mp4 in `folder`: never a path, and never over a file that is there. */
function newFile(folder: string, name: string): string {
  const base = cleanName(name.replace(/\.mp4$/i, ''), 'video');
  let file = path.join(folder, `${base}.mp4`);
  for (let n = 2; fs.existsSync(file) || fs.existsSync(`${file}.part`); n++) file = path.join(folder, `${base} ${n}.mp4`);
  return file;
}

/** The app in a hidden window, told what to make; what it says comes on its standard output. */
function run(args: string[], userData: string): ChildProcess {
  const program = electron();
  const env = { ...process.env };
  // set by agents that are Electron apps themselves; it would start plain Node instead of the app
  delete env.ELECTRON_RUN_AS_NODE;
  const flags = (process.env.CARDS_ELECTRON_FLAGS ?? '').split(' ').filter(Boolean);
  return spawn(program, [root(), ...args, `--user-data-dir=${userData}`, ...flags], { env, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
}

const answerIn = (said: string): { ok?: string; failed?: string } => ({
  ok: /\[export\] ok (\{.*\})/.exec(said)?.[1],
  failed: /\[export\] FAILED (.*)/.exec(said)?.[1],
});

export class Renderer {
  private job: Job | null = null;
  /** One run for pictures at a time. */
  private pictures: Promise<unknown> = Promise.resolve();

  constructor(private readonly data: string) {}

  /** Starts the video of `project`, or goes on waiting for the one already being made. */
  async render(project: string, format: string, folder: string, name: string): Promise<Rendered> {
    if (this.job && this.job.project !== project && !this.job.over) throw new Refusal(`Another video is being rendered (${this.job.file}). Try again when it is done.`);
    if (!this.job || this.job.project !== project) this.job = this.start(project, format, folder, name);
    const job = this.job;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<Rendered>((resolve) => {
      timer = setTimeout(() => resolve({ state: 'rendering', file: job.file, note: 'Still rendering. Call export_video again with the same project to wait for it.' }), WAIT_MS);
    });
    try {
      const out = await Promise.race([job.done, late]);
      // told once: the next call makes a new video
      if (out.state === 'done' && this.job === job) this.job = null;
      return out;
    } catch (err) {
      if (this.job === job) this.job = null;
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  /** The pictures of a 4:5 project, as the app exports them, in a new folder inside `folder`. */
  images(project: string, folder: string, name: string, captions = false): Promise<{ folder: string; files: string[] }> {
    const next = this.pictures.catch(() => {}).then(() => this.post(project, folder, name, captions));
    this.pictures = next;
    return next;
  }

  private async post(project: string, folder: string, name: string, captions: boolean): Promise<{ folder: string; files: string[] }> {
    electron(); // before anything is made
    fs.mkdirSync(folder, { recursive: true });
    const base = path.join(folder, `${cleanName(name, 'post')} - 4x5 PNG`);
    let into = base;
    for (let n = 2; fs.existsSync(into); n++) into = `${base} ${n}`;
    fs.mkdirSync(into);
    try {
      const child = run([`--project=${project}`, `--pngs=${into}`, ...(captions ? ['--captions'] : [])], path.join(this.data, 'preview'));
      let said = '';
      child.stdout!.on('data', (d: Buffer) => (said = (said + d.toString()).slice(-16000)));
      const stuck = setTimeout(() => child.kill(), 2 * PICTURES_MS);
      const code = await new Promise<number | null>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
      }).finally(() => clearTimeout(stuck));
      const { ok, failed } = answerIn(said);
      if (!ok) throw new Refusal(`The pictures could not be made: ${failed ?? `the app closed early (${code})`}`);
      return { folder: into, files: (JSON.parse(ok) as { files: string[] }).files };
    } catch (err) {
      // the folder was made here and holds only what this run wrote
      fs.rmSync(into, { recursive: true, force: true });
      throw err;
    }
  }

  /** A PowerPoint file or a PDF as the app reads it: `slides.json` and a picture of each slide or page, written to `into`. */
  slides(file: string, into: string): Promise<void> {
    const next = this.pictures.catch(() => {}).then(async () => {
      const child = run([`--import=${file}`, `--into=${into}`], path.join(this.data, 'preview'));
      let said = '';
      child.stdout!.on('data', (d: Buffer) => (said = (said + d.toString()).slice(-8000)));
      const stuck = setTimeout(() => child.kill(), SLIDES_MS);
      const code = await new Promise<number | null>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
      }).finally(() => clearTimeout(stuck));
      const { ok, failed } = answerIn(said);
      if (!ok) throw new Refusal(`The file could not be read: ${failed ?? `the app closed early (${code})`}`);
    });
    this.pictures = next;
    return next;
  }

  /** The five theme colors of one of the project's pictures, read by the app. */
  colors(project: string, asset: string): Promise<string[]> {
    const next = this.pictures.catch(() => {}).then(async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-preview-'));
      try {
        const child = run([`--project=${project}`, `--preview=${dir}`, `--colors=${asset}`], path.join(this.data, 'preview'));
        let said = '';
        child.stdout!.on('data', (d: Buffer) => (said = (said + d.toString()).slice(-8000)));
        const stuck = setTimeout(() => child.kill(), PICTURES_MS);
        const code = await new Promise<number | null>((resolve, reject) => {
          child.on('error', reject);
          child.on('close', resolve);
        }).finally(() => clearTimeout(stuck));
        const { ok, failed } = answerIn(said);
        if (!ok) throw new Refusal(`The colors could not be read: ${failed ?? `the app closed early (${code})`}`);
        return (JSON.parse(ok) as { colors: string[] }).colors;
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
    this.pictures = next;
    return next;
  }

  /** Cards and ends of `project` as the app draws them, and what of each does not fit, in the order asked. */
  preview(project: string, parts: Part[]): Promise<Pictured[]> {
    const next = this.pictures.catch(() => {}).then(() => this.picture(project, parts));
    this.pictures = next;
    return next;
  }

  private async picture(project: string, parts: Part[]): Promise<Pictured[]> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-preview-'));
    try {
      const cards = parts.filter((p) => typeof p === 'number');
      const ends = parts.filter((p) => typeof p === 'string');
      const child = run([`--project=${project}`, `--preview=${dir}`, `--pick=${cards.join(',')}`, `--ends=${ends.join(',')}`], path.join(this.data, 'preview'));
      let said = '';
      child.stdout!.on('data', (d: Buffer) => (said = (said + d.toString()).slice(-8000)));
      const stuck = setTimeout(() => child.kill(), PICTURES_MS);
      const code = await new Promise<number | null>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
      }).finally(() => clearTimeout(stuck));
      const { ok, failed } = answerIn(said);
      if (!ok) throw new Refusal(`The cards could not be drawn: ${failed ?? `the app closed early (${code})`}`);
      const made = JSON.parse(ok) as { cards: (Omit<Pictured, 'png'> & { file: string })[] };
      const read = made.cards.map(({ file, ...c }) => ({ ...c, png: fs.readFileSync(path.join(dir, path.basename(file))) }));
      return parts.flatMap((p) => read.filter((c) => c.card === p));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  /** The server is closing: a render nobody can ask about is not left running. */
  stop(): void {
    if (!this.job || this.job.over) return;
    this.job.process.kill();
    fs.rmSync(`${this.job.file}.part`, { force: true });
  }

  private start(project: string, format: string, folder: string, name: string): Job {
    electron(); // before anything is made
    fs.mkdirSync(folder, { recursive: true });
    const file = newFile(folder, name);
    const child = run([`--project=${project}`, `--export=${file}`, `--format=${format}`], path.join(this.data, 'render'));
    let said = '';
    child.stdout!.on('data', (d: Buffer) => (said = (said + d.toString()).slice(-4000)));
    const job = { project, file, process: child, over: false } as Job;
    job.done = new Promise<Rendered>((resolve, reject) => {
      const stuck = setTimeout(() => child.kill(), MOST_MS);
      const fail = (why: string): void => {
        job.over = true;
        clearTimeout(stuck);
        fs.rmSync(`${file}.part`, { force: true });
        reject(new Refusal(`The video could not be rendered: ${why}`));
      };
      child.on('error', (e) => fail(e.message));
      child.on('close', (code) => {
        const { ok, failed } = answerIn(said);
        if (!ok || !fs.existsSync(file)) return fail(failed ?? `the app closed early (${code})`);
        job.over = true;
        clearTimeout(stuck);
        // the list of frames the app writes beside a video is for checking the app itself
        fs.rmSync(`${file}.frames.json`, { force: true });
        const result = JSON.parse(ok) as { duration: number; bytes: number };
        resolve({ state: 'done', file, seconds: Math.round(result.duration * 100) / 100, bytes: result.bytes });
      });
    });
    // a failure nobody is waiting for yet is told on the next call
    job.done.catch(() => {});
    return job;
  }
}
