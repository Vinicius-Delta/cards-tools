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

/**
 * Images belonging to the open project. They live in memory as bytes and are served to the engine as
 * blob: URLs (same origin, so the canvas stays untainted and WebGL can upload it). Written to
 * `<project>/assets/` on save.
 */
export class AssetStore {
  private readonly items = new Map<string, Asset>();

  has(name: string): boolean {
    return this.items.has(name);
  }

  urlOf(name: string): string | undefined {
    return this.items.get(name)?.url;
  }

  /** Adds raw bytes under `assets/<base>-<hash>.<ext>` and returns that name (same file = same name). */
  add(fileName: string, bytes: Uint8Array, saved = false): string {
    const m = /^(.*?)(?:\.([a-z0-9]+))?$/i.exec(fileName.split(/[\\/]/).pop() ?? 'image');
    const ext = (m?.[2] ?? 'png').toLowerCase();
    const base = (m?.[1] ?? 'image').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image';
    const name = `${ASSET_PREFIX}${base}-${fnv(bytes)}.${ext}`;
    if (!this.items.has(name)) {
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME[ext] ?? 'application/octet-stream' }));
      this.items.set(name, { bytes, url, saved });
    }
    return name;
  }

  async addFile(file: File): Promise<string> {
    return this.add(file.name, new Uint8Array(await file.arrayBuffer()));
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

  /** Marks everything unsaved (used by "Save as" into a new folder). */
  markAllUnsaved(): void {
    for (const a of this.items.values()) a.saved = false;
  }

  clear(): void {
    for (const a of this.items.values()) URL.revokeObjectURL(a.url);
    this.items.clear();
  }
}
