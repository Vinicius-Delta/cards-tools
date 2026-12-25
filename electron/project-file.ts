/**
 * A project as one file (`name.cards`): a ZIP holding the same `project.json` and `assets/` a project
 * folder has. Videos have to be files to be played, so opening one unpacks them into a work folder.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { VIDEO_RE } from '../src/project/media';
import { ASSET_RE, type OpenedProject } from './project-io';
import { extractEntry, readEntry, writeZip, zipEntries, type ZipSource } from './zip';

export const PROJECT_EXT = 'cards';
export const isProjectFile = (p: string): boolean => p.toLowerCase().endsWith(`.${PROJECT_EXT}`);

/** Where the videos of the project file `file` are kept while it is in use. */
export const workDirFor = (root: string, file: string): string =>
  path.join(root, crypto.createHash('sha1').update(path.resolve(file)).digest('hex').slice(0, 16));

/** An asset name that stays inside `assets/`: nothing else in the archive is ever read or written out. */
const isAsset = (name: string): boolean => ASSET_RE.test(name) && !/^assets\/\.+$/.test(name);

/** `dir` of the result is the project file itself. */
export async function readProjectFile(file: string, workDir: string): Promise<OpenedProject> {
  const fd = fs.openSync(file, 'r');
  try {
    let json: string | null = null;
    const assets: Record<string, Uint8Array> = {};
    const videos: string[] = [];
    for (const e of zipEntries(fd)) {
      if (e.name === 'project.json') json = readEntry(fd, e).toString('utf8');
      else if (isAsset(e.name)) {
        if (VIDEO_RE.test(e.name)) {
          // a name carries a hash of the content, so a copy of the right size is the same video
          const to = path.join(workDir, e.name);
          if (!(fs.existsSync(to) && fs.statSync(to).size === e.size)) {
            fs.mkdirSync(path.dirname(to), { recursive: true });
            await extractEntry(fd, e, to);
          }
          videos.push(e.name);
        } else assets[e.name] = new Uint8Array(readEntry(fd, e));
      }
    }
    if (json === null) throw new Error('There is no project.json in this file');
    return { dir: file, json, assets, videos };
  } finally {
    fs.closeSync(fd);
  }
}

/** As for folders: a file saved by an earlier version of the app is kept beside the new one, once. */
function keepOldVersion(file: string, next: string): void {
  if (!fs.existsSync(file)) return;
  let old: unknown;
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const entry = zipEntries(fd).find((e) => e.name === 'project.json');
      if (!entry) return;
      old = (JSON.parse(readEntry(fd, entry).toString('utf8')) as { version?: unknown }).version;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return;
  }
  const now = (JSON.parse(next) as { version?: unknown }).version;
  if (typeof old !== 'number' || typeof now !== 'number' || old >= now) return;
  const copy = file.replace(/\.cards$/i, `.v${old}.${PROJECT_EXT}`);
  if (!fs.existsSync(copy)) fs.copyFileSync(file, copy);
}

/** Two saves of one file must not write at the same time: each waits for the one before. */
const queue = new Map<string, Promise<void>>();

/**
 * Writes the whole project: `assets` are the pictures (all of them, not only new ones), `videos`
 * where each video is on disk now.
 */
export function writeProjectFile(file: string, json: string, assets: Record<string, Uint8Array>, videos: { name: string; path: string }[], tmp?: string): Promise<void> {
  for (const name of [...Object.keys(assets), ...videos.map((v) => v.name)]) if (!isAsset(name)) throw new Error(`Bad asset name: ${name}`);
  JSON.parse(json); // refuse to write something that is not JSON
  const sources: ZipSource[] = [
    { name: 'project.json', data: Buffer.from(json, 'utf8') },
    ...Object.entries(assets).map(([name, b]) => ({ name, data: Buffer.from(b.buffer, b.byteOffset, b.byteLength) })),
    ...videos.map((v) => ({ name: v.name, file: v.path })),
  ];
  const run = (queue.get(file) ?? Promise.resolve())
    .catch(() => {})
    .then(() => {
      keepOldVersion(file, json);
      return writeZip(file, sources, tmp);
    });
  queue.set(file, run);
  return run;
}
