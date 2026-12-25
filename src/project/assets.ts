import { isVideoName, mediaUrl, type MediaInfo } from './media';
import { ASSET_PREFIX } from './schema';

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

interface Asset {
  bytes: Uint8Array;
  url: string;
  /** Already written to the project folder. */
  saved: boolean;
}

function fnv(bytes: Uint8Array): string {
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** `assets/<base>-<hash>.<ext>` for a picture: the same file gets the same name. */
export function assetName(fileName: string, bytes: Uint8Array): string {
  const m = /^(.*?)(?:\.([a-z0-9]+))?$/i.exec(fileName.split(/[\\/]/).pop() ?? 'image');
  const ext = (m?.[2] ?? 'png').toLowerCase();
  const base = (m?.[1] ?? 'image').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image';
  return `${ASSET_PREFIX}${base}-${fnv(bytes)}.${ext}`;
}

/**
 * Images belonging to the open project. They live in memory as bytes and are served to the engine as
 * blob: URLs (same origin, so the canvas stays untainted and WebGL can upload it). Written to
 * `<project>/assets/` on save.
 */
export class AssetStore {
  private readonly items = new Map<string, Asset>();
  /** Videos: known by name and size here, their bytes stay on disk. */
  private readonly videos = new Map<string, MediaInfo>();

  has(name: string): boolean {
    return this.items.has(name) || this.videos.has(name);
  }

  urlOf(name: string): string | undefined {
    return this.videos.has(name) ? mediaUrl(name) : this.items.get(name)?.url;
  }

  /** Adds raw bytes under `assets/<base>-<hash>.<ext>` and returns that name (same file = same name). */
  add(fileName: string, bytes: Uint8Array, saved = false): string {
    const name = assetName(fileName, bytes);
    const ext = name.slice(name.lastIndexOf('.') + 1);
    if (!this.items.has(name)) {
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME[ext] ?? 'application/octet-stream' }));
      this.items.set(name, { bytes, url, saved });
    }
    return name;
  }

  async addFile(file: File): Promise<string> {
    if (!isVideoName(file.name)) return this.add(file.name, new Uint8Array(await file.arrayBuffer()));
    const path = window.api?.pathForFile(file);
    if (!path) throw new Error('Videos need the desktop app and a file on this computer');
    const info = await window.api.addMedia(path);
    this.videos.set(info.name, info);
    return info.name;
  }

  /** Registers the videos of a project opened from disk. */
  loadVideos(list: MediaInfo[]): void {
    for (const v of list) this.videos.set(v.name, v);
  }

  videoInfo(name: string): MediaInfo | undefined {
    return this.videos.get(name);
  }

  /** Adds a picture that already has its name (one from a saved theme), to be written on the next save. */
  put(name: string, bytes: Uint8Array): void {
    if (this.items.has(name)) return;
    this.load(name, bytes);
    this.items.get(name)!.saved = false;
  }

  /** Registers an asset loaded from disk under its stored name (keeps the name as saved). */
  load(name: string, bytes: Uint8Array): void {
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME[ext] ?? 'application/octet-stream' }));
    this.items.set(name, { bytes, url, saved: true });
  }

  /** Assets not yet on disk, keyed by name relative to the project folder (e.g. `assets/x.png`). */
  unsaved(keep?: Set<string>): Record<string, Uint8Array> {
    const out: Record<string, Uint8Array> = {};
    for (const [name, a] of this.items) if (!a.saved && (!keep || keep.has(name))) out[name] = a.bytes;
    return out;
  }

  /** Marks only the assets that were actually written (the names `unsaved` returned for that save). */
  markSaved(names: Iterable<string>): void {
    for (const name of names) {
      const a = this.items.get(name);
      if (a) a.saved = true;
    }
  }

  /** The pictures named in `keep`, saved or not: a project file is written whole. */
  all(keep: Set<string>): Record<string, Uint8Array> {
    const out: Record<string, Uint8Array> = {};
    for (const [name, a] of this.items) if (keep.has(name)) out[name] = a.bytes;
    return out;
  }

  clear(): void {
    for (const a of this.items.values()) URL.revokeObjectURL(a.url);
    this.items.clear();
    this.videos.clear();
  }
}
