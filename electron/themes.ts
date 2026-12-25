/**
 * The user's own themes on disk: `themes.json` with the pictures they use in `assets/`, both inside
 * one folder of the app's data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ASSET_RE } from './project-io';

export interface ThemeFiles {
  json: string;
  assets: Record<string, Uint8Array>;
}

const inside = (name: string): boolean => ASSET_RE.test(name) && !/^assets\/\.+$/.test(name);

/** What is saved, or an empty list. Pictures no theme uses any more are cleared away here. */
export function readThemes(dir: string): ThemeFiles {
  const file = path.join(dir, 'themes.json');
  const assets: Record<string, Uint8Array> = {};
  if (!fs.existsSync(file)) return { json: '[]', assets };
  const json = fs.readFileSync(file, 'utf8');
  try {
    JSON.parse(json);
  } catch {
    // set aside rather than written over
    fs.renameSync(file, path.join(dir, 'themes.unreadable.json'));
    return { json: '[]', assets };
  }
  const folder = path.join(dir, 'assets');
  for (const f of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
    const name = `assets/${f}`;
    const full = path.join(folder, f);
    if (!inside(name) || !fs.statSync(full).isFile()) continue;
    if (json.includes(JSON.stringify(name))) assets[name] = new Uint8Array(fs.readFileSync(full));
    else fs.rmSync(full);
  }
  return { json, assets };
}

/** Pictures first, then the list, so that it never names one that is not there. */
export function writeThemes(dir: string, { json, assets }: ThemeFiles): void {
  for (const name of Object.keys(assets)) if (!inside(name)) throw new Error(`Bad asset name: ${name}`);
  JSON.parse(json);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  for (const [name, bytes] of Object.entries(assets)) {
    // a name carries the picture's hash: what is there is already it
    const full = path.join(dir, name);
    if (!fs.existsSync(full)) fs.writeFileSync(full, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  }
  const tmp = path.join(dir, 'themes.json.tmp');
  fs.writeFileSync(tmp, json);
  fs.renameSync(tmp, path.join(dir, 'themes.json'));
}
