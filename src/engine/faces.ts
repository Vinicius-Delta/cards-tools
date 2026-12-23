import * as THREE from 'three';
import { FACE_H, FACE_W } from '../cards/kit';
import { BACK_H, BACK_W, drawBackArt, type CardBack } from './backs';

export { FACE_H, FACE_W };

export function makeFaceCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = FACE_W;
  canvas.height = FACE_H;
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
export function drawBack(back: CardBack, maxAniso: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeFaceCanvas();
  ctx.scale(FACE_W / BACK_W, FACE_H / BACK_H);
  drawBackArt(ctx, back);
  return toTexture(canvas, true, maxAniso);
}
