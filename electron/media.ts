/**
 * Videos of the open project. They stay on disk: the page plays them from `media://asset/<file>`,
 * and saving copies them into `<project>/assets/`.
 */
import { protocol } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { MediaInfo } from '../src/project/media';
import { ASSET_RE } from './project-io';
import { probe, takeVideo, type Probe } from './video-file';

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
  const found = await takeVideo(source);
  files.set(found.name, found.file);
  return info(found.name, found.probe);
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
