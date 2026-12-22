import fs from 'node:fs';
import path from 'node:path';

/** Assets live flat in `<project>/assets/` and are referenced as `assets/<file>`. */
export const ASSET_RE = /^assets\/[A-Za-z0-9._-]+$/;

export interface OpenedProject {
  dir: string;
  json: string;
  assets: Record<string, Uint8Array>;
}

export function readProject(dir: string): OpenedProject {
  const json = fs.readFileSync(path.join(dir, 'project.json'), 'utf8');
  const assets: Record<string, Uint8Array> = {};
  const assetsDir = path.join(dir, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const f of fs.readdirSync(assetsDir)) {
      const full = path.join(assetsDir, f);
      if (fs.statSync(full).isFile() && ASSET_RE.test(`assets/${f}`)) assets[`assets/${f}`] = new Uint8Array(fs.readFileSync(full));
    }
  }
  return { dir, json, assets };
}

/** Writes new assets first, then project.json (so a failure never leaves a json pointing at nothing). */
export function writeProject(dir: string, json: string, assets: Record<string, Uint8Array>): void {
  for (const name of Object.keys(assets)) if (!ASSET_RE.test(name)) throw new Error(`Bad asset name: ${name}`);
  JSON.parse(json); // refuse to write something that is not JSON
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  for (const [name, bytes] of Object.entries(assets)) {
    fs.writeFileSync(path.join(dir, name), Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  }
  const tmp = path.join(dir, 'project.json.tmp');
  fs.writeFileSync(tmp, json);
  fs.renameSync(tmp, path.join(dir, 'project.json'));
}
