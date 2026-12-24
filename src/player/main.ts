/**
 * The script of an exported web page. The page carries the deck and its pictures and videos as
 * data, so it opens from a file with no connection.
 */
import type { DeckSpec } from '../engine/types';
import { ASSET_REF, type PageData } from './data';
import { mountPlayer } from './player';

/** A blob URL that ends in the file's name, by which the cards tell pictures from videos. */
function blobUrl(name: string, dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  const type = dataUrl.slice(5, dataUrl.indexOf(';'));
  const text = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return `${URL.createObjectURL(new Blob([bytes], { type }))}#/${name.slice(name.lastIndexOf('/') + 1)}`;
}

/** The deck with every reference to an asset replaced by where its bytes now are. */
function resolve(value: unknown, urls: Map<string, string>): unknown {
  if (typeof value === 'string') return value.startsWith(ASSET_REF) ? (urls.get(value.slice(ASSET_REF.length)) ?? '') : value;
  if (Array.isArray(value)) return value.map((v) => resolve(v, urls));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, urls)]));
  return value;
}

async function main(): Promise<void> {
  try {
    const data = JSON.parse(document.getElementById('deck')!.textContent ?? '') as PageData;
    const urls = new Map(Object.entries(data.assets).map(([name, url]) => [name, blobUrl(name, url)]));
    // canvas text does not ask for a font by itself
    await Promise.all([...document.fonts].map((f) => f.load().catch(() => undefined)));
    await mountPlayer(document.body, resolve(data.spec, urls) as DeckSpec);
  } catch (err) {
    console.error(err);
    const p = document.createElement('p');
    p.textContent = 'This page could not show its cards. It needs a browser with WebGL turned on.';
    document.body.appendChild(p);
  }
}

void main();
