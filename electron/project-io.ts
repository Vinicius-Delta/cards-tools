import fs from 'node:fs';
import path from 'node:path';
import { VIDEO_RE } from '../src/project/media';

/** Assets live flat in `<project>/assets/` and are referenced as `assets/<file>`. */
export const ASSET_RE = /^assets\/[A-Za-z0-9._-]+$/;

export interface OpenedProject {
  dir: string;
  json: string;
  assets: Record<string, Uint8Array>;
  /** Names of the videos, which are left on disk. */
  videos: string[];
}

export function readProject(dir: string): OpenedProject {
  const json = fs.readFileSync(path.join(dir, 'project.json'), 'utf8');
  const assets: Record<string, Uint8Array> = {};
  const videos: string[] = [];
  const assetsDir = path.join(dir, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const f of fs.readdirSync(assetsDir)) {
      const full = path.join(assetsDir, f);
      if (!fs.statSync(full).isFile() || !ASSET_RE.test(`assets/${f}`)) continue;
      if (VIDEO_RE.test(f)) videos.push(`assets/${f}`);
      else assets[`assets/${f}`] = new Uint8Array(fs.readFileSync(full));
    }
  }
  return { dir, json, assets, videos };
}

/**
 * A project saved by an earlier version of the app does not open there again once converted, so the
 * file as it was is kept beside it (`project.v1.json`), once.
 */
function keepOldVersion(dir: string, next: string): void {
  const file = path.join(dir, 'project.json');
  if (!fs.existsSync(file)) return;
  let old: unknown;
  try {
    old = (JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: unknown }).version;
  } catch {
    return;
  }
  const now = (JSON.parse(next) as { version?: unknown }).version;
  if (typeof old !== 'number' || typeof now !== 'number' || old >= now) return;
  const copy = path.join(dir, `project.v${old}.json`);
  if (!fs.existsSync(copy)) fs.copyFileSync(file, copy);
}

/** Writes new assets first, then project.json (so a failure never leaves a json pointing at nothing). */
export function writeProject(dir: string, json: string, assets: Record<string, Uint8Array>): void {
  for (const name of Object.keys(assets)) if (!ASSET_RE.test(name)) throw new Error(`Bad asset name: ${name}`);
  JSON.parse(json); // refuse to write something that is not JSON
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  for (const [name, bytes] of Object.entries(assets)) {
    fs.writeFileSync(path.join(dir, name), Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  }
  keepOldVersion(dir, json);
  const tmp = path.join(dir, 'project.json.tmp');
  fs.writeFileSync(tmp, json);
  fs.renameSync(tmp, path.join(dir, 'project.json'));
}
