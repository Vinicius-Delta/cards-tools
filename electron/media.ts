/**
 * Videos of the open project. They stay on disk: the page plays them from `media://asset/<file>`,
 * and saving copies them into `<project>/assets/`.
 */
import { protocol } from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { VIDEO_RE, type MediaInfo } from '../src/project/media';
import { ASSET_RE } from './project-io';

/** Where each video is on disk right now. */
const files = new Map<string, string>();

export const mediaFile = (name: string): string | undefined => files.get(name);
const sound = new Set<string>();
export const mediaHasSound = (name: string): boolean => sound.has(name);
/** For a file that does not say how its colors are coded: what the page takes it to be. */
const assumed = new Map<string, 'bt709' | 'smpte170m'>();
export const mediaAssumedMatrix = (name: string): string | undefined => assumed.get(name);

/** Must run before the app is ready. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);
}

/** A file as a stream of the bytes from `start` to `end`, so that the player can jump about in it. */
function bytes(file: string, start: number, end: number): ReadableStream<Uint8Array> {
  let handle: fs.promises.FileHandle | null = null;
  let at = start;
  const close = async (): Promise<void> => {
    const h = handle;
    handle = null;
    await h?.close();
  };
  return new ReadableStream<Uint8Array>({
    async start() {
      handle = await fs.promises.open(file, 'r');
    },
    async pull(controller) {
      if (!handle) return;
      const buf = Buffer.alloc(Math.min(1 << 20, end - at + 1));
      const { bytesRead } = await handle.read(buf, 0, buf.length, at);
      at += bytesRead;
      if (bytesRead) controller.enqueue(buf.subarray(0, bytesRead));
      if (!bytesRead || at > end) {
        controller.close();
        await close();
      }
    },
    cancel: close,
  });
}

export function serveMedia(): void {
  protocol.handle('media', async (request) => {
    const file = files.get(`assets/${decodeURIComponent(new URL(request.url).pathname.slice(1))}`);
    if (!file || !fs.existsSync(file)) return new Response(null, { status: 404 });
    const { size } = await fs.promises.stat(file);
    const range = /bytes=(\d*)-(\d*)/.exec(request.headers.get('range') ?? '');
    let start = 0;
    let end = size - 1;
    if (range?.[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else if (range?.[2]) start = Math.max(0, size - Number(range[2]));
    if (start > end) return new Response(null, { status: 416 });
    const headers: Record<string, string> = {
      'Content-Type': /\.webm$/i.test(file) ? 'video/webm' : 'video/mp4',
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
    };
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    return new Response(bytes(file, start, end), { status: range ? 206 : 200, headers });
  });
}

function ffmpeg(args: string[]): Promise<{ code: number; log: string }> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error('ffmpeg binary not found'));
    const proc = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let log = '';
    proc.stderr.on('data', (d: Buffer) => (log = (log + d.toString()).slice(-20000)));
    proc.on('error', reject);
    proc.on('close', (code) => resolve({ code: code ?? -1, log }));
  });
}

interface Probe {
  width: number;
  height: number;
  duration: number;
  hasAudio: boolean;
  /** The page can play it as it is. */
  playable: boolean;
  /** The file says how its colors are coded. */
  tagged: boolean;
}

/** What ffmpeg says about a file (`ffmpeg -i` with no output prints it and stops). */
async function probe(file: string): Promise<Probe> {
  const { log } = await ffmpeg(['-hide_banner', '-i', file]);
  const video = /Stream #\S+.*?Video: (\w+)(.*)/.exec(log);
  const size = video && /,\s(\d{2,5})x(\d{2,5})/.exec(video[2]);
  if (!video || !size) throw new Error('No video in this file');
  const at = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const audio = /Stream #\S+.*?Audio: (\w+)/.exec(log);
  // phones store upright video sideways, with a note to turn it
  const turned = /rotation of -?90|rotate\s*:\s*-?(90|270)/.test(log);
  const [width, height] = [Number(size[1]), Number(size[2])];
  const playable =
    ['h264', 'vp8', 'vp9', 'av1'].includes(video[1]) &&
    /yuvj?420p[^0-9]/.test(video[2]) &&
    (!audio || ['aac', 'mp3', 'opus', 'vorbis', 'flac'].includes(audio[1]));
  return {
    width: turned ? height : width,
    height: turned ? width : height,
    duration: at ? Number(at[1]) * 3600 + Number(at[2]) * 60 + Number(at[3]) : 0,
    hasAudio: !!audio,
    playable,
    tagged: /\((?:[^()]*, )?(?:bt709|bt601|smpte170m|bt470bg|bt2020)/.test(video[2]),
  };
}

/** The same file always gets the same name. */
function nameFor(source: string, ext: string): string {
  const stat = fs.statSync(source);
  const head = Buffer.alloc(Math.min(stat.size, 1 << 20));
  const fd = fs.openSync(source, 'r');
  fs.readSync(fd, head, 0, head.length, 0);
  fs.closeSync(fd);
  const hash = crypto.createHash('sha1').update(head).update(String(stat.size)).digest('hex').slice(0, 8);
  const base = path.basename(source, path.extname(source)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
  return `assets/${base}-${hash}.${ext}`;
}

function info(name: string, p: Probe): MediaInfo {
  if (p.hasAudio) sound.add(name);
  else sound.delete(name);
  // like the page, take high definition to be BT.709 and anything smaller BT.601
  if (p.tagged) assumed.delete(name);
  else assumed.set(name, Math.min(p.width, p.height) >= 720 ? 'bt709' : 'smpte170m');
  return { name, width: p.width, height: p.height, duration: p.duration, hasAudio: p.hasAudio };
}

/** Takes in a video picked by the person, converting one the page cannot play (an iPhone's HEVC, for one). */
export async function addMedia(source: string): Promise<MediaInfo> {
  if (!VIDEO_RE.test(source) || !fs.statSync(source).isFile()) throw new Error('That is not a video file');
  const found = await probe(source);
  if (found.playable) {
    const name = nameFor(source, path.extname(source).slice(1).toLowerCase());
    files.set(name, source);
    return info(name, found);
  }
  const name = nameFor(source, 'mp4');
  const dir = path.join(os.tmpdir(), 'cards-media');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, path.basename(name));
  if (!fs.existsSync(out)) {
    const part = `${out}.part.mp4`;
    const { code, log } = await ffmpeg([
      '-y', '-loglevel', 'error', '-i', source,
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', part,
    ]);
    if (code !== 0) {
      fs.rmSync(part, { force: true });
      throw new Error(`Could not convert the video: ${log.trim().split('\n').pop()}`);
    }
    fs.renameSync(part, out);
  }
  files.set(name, out);
  return info(name, await probe(out));
}

/** A video found in the folder of a project being opened; null if it cannot be read. */
export async function openMedia(dir: string, name: string): Promise<MediaInfo | null> {
  const file = path.join(dir, name);
  try {
    const found = await probe(file);
    files.set(name, file);
    return info(name, found);
  } catch {
    return null;
  }
}

/** Puts the named videos into the project folder `dir`. */
export async function copyMedia(dir: string, names: string[]): Promise<void> {
  for (const name of names) {
    if (!ASSET_RE.test(name)) throw new Error(`Bad asset name: ${name}`);
    const from = files.get(name);
    const to = path.join(dir, name);
    // one that is missing stays missing: the rest of the project still has to be saved
    if (!from || !fs.existsSync(from)) continue;
    if (path.resolve(from) !== path.resolve(to) && !(fs.existsSync(to) && fs.statSync(to).size === fs.statSync(from).size)) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      await fs.promises.copyFile(from, `${to}.part`);
      await fs.promises.rename(`${to}.part`, to);
    }
    files.set(name, to);
  }
}
