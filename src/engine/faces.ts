import * as THREE from 'three';
import { faceSize } from '../cards/kit';
import { backSize, drawBackArt, type CardBack } from './backs';
import type { Format } from './types';

export { faceSize };

export function makeFaceCanvas(format?: Format, size: { w: number; h: number } = faceSize(format)): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  // CPU-backed on purpose: Chrome may otherwise switch a busy canvas between GPU and CPU rasterization
  // mid-run, which changes anti-aliasing for a frame and breaks frame-exact determinism.
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! };
}

export function toTexture(canvas: HTMLCanvasElement, srgb: boolean, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** The back of every card in the deck. */
export function drawBack(back: CardBack, maxAniso: number, format?: Format, shape?: { w: number; h: number }): THREE.CanvasTexture {
  const { canvas, ctx } = makeFaceCanvas(format, shape);
  // a card of its own shape has the pattern drawn tall, at that shape
  const art = shape ? { w: 600, h: Math.round((600 * shape.h) / shape.w) } : backSize(format);
  ctx.scale(canvas.width / art.w, canvas.height / art.h);
  drawBackArt(ctx, back, format, art);
  return toTexture(canvas, true, maxAniso);
}
