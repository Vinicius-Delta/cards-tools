/**
 * GIF export: a few cards played as in the video (the whole frame), or one card by itself on a
 * see-through background. Loops forever; at most `GIF_LIMIT` seconds.
 */
import * as THREE from 'three';
import { rendererFor } from '../cards';
import { CARD_ROOM, DeckScene, NOTE_HEAD } from '../engine/deck';
import { CARD_SHAPES } from '../engine/layout';
import type { DeckSpec } from '../engine/types';
import type { ExportResult } from '../renderer/api';
import { finishExport, Preview } from './preview';

export const GIF_LIMIT = 15;
export const GIF_MAX_CARDS = 3;
/** A GIF counts its delays in hundredths of a second: 20 frames a second is exact. */
export const GIF_FPS = 20;
/** The longer side, in pixels: half the video's, which keeps the file shareable. */
const LONG_SIDE = 960;

export type GifPlan =
  | { kind: 'sequence'; spec: DeckSpec }
  | { kind: 'card'; spec: DeckSpec; index: number; seconds: number };

/** The deck cut down to the cards at `picks`, which keep their numbers, without opening or closing. */
export function sequenceSpec(spec: DeckSpec, picks: number[]): DeckSpec {
  return {
    ...spec,
    intro: { ...spec.intro, hidden: true },
    outro: { ...spec.outro, hidden: true },
    cards: picks.map((i) => ({ ...spec.cards[i], number: { index: i, total: spec.cards.length } })),
  };
}

function hasNotes(spec: DeckSpec, index: number): boolean {
  const card = spec.cards[index];
  return !!card && !!rendererFor(card).notes?.(card.data).length;
}

export function gifSize(plan: GifPlan): { width: number; height: number } {
  const format = plan.spec.format ?? '9:16';
  const shape = CARD_SHAPES[format];
  const [w, h] = plan.kind === 'card' ? [shape.w + 2 * CARD_ROOM, shape.h + 2 * CARD_ROOM + (hasNotes(plan.spec, plan.index) ? NOTE_HEAD : 0)] : format === '16:9' ? [16, 9] : format === '4:5' ? [4, 5] : [9, 16];
  const even = (n: number): number => Math.round(n / 2) * 2;
  return w >= h ? { width: LONG_SIDE, height: even((LONG_SIDE * h) / w) } : { width: even((LONG_SIDE * w) / h), height: LONG_SIDE };
}

/** WebGL hands out see-through pixels already dimmed by their alpha; a GIF wants their own color. */
function undim(rgba: Uint8Array): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a === 0 || a === 255) continue;
    rgba[i] = Math.min(255, (rgba[i] * 255) / a);
    rgba[i + 1] = Math.min(255, (rgba[i + 1] * 255) / a);
    rgba[i + 2] = Math.min(255, (rgba[i + 2] * 255) / a);
  }
}

export async function exportGif(plan: GifPlan, out: string, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<ExportResult> {
  const { width, height } = gifSize(plan);
  const canvas = document.createElement('canvas');
  if (plan.kind === 'sequence') {
    const preview = new Preview(canvas, null);
    try {
      preview.setFormat(plan.spec.format ?? '9:16');
      await preview.setDeck(plan.spec);
      return await preview.exportMp4({ out, width, height, fps: GIF_FPS, gif: { alpha: false } }, onProgress, signal);
    } finally {
      preview.dispose();
      preview.renderer.forceContextLoss();
    }
  }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const deck = new DeckScene(plan.spec, renderer.capabilities.getMaxAnisotropy());
  try {
    await deck.prepare();
    signal?.throwIfAborted();
    const frames = Math.round(plan.seconds * GIF_FPS);
    await window.api.exportStart({ out, width, height, fps: GIF_FPS, gif: { alpha: true }, videos: [], seconds: frames / GIF_FPS });
    const gl = renderer.getContext();
    const buf = new Uint8Array(width * height * 4);
    let drawn = '';
    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted();
      const signature = deck.cardSignature(plan.index, i / GIF_FPS);
      if (signature === drawn) await window.api.exportRepeat();
      else {
        deck.renderCard(renderer, plan.index, i / GIF_FPS);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        undim(buf);
        await window.api.exportFrame(buf);
        drawn = signature;
      }
      if (i % 10 === 0) onProgress?.(i, frames);
    }
    onProgress?.(frames, frames);
    return await finishExport(signal);
  } catch (err) {
    await window.api.exportAbort();
    throw err;
  } finally {
    deck.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
