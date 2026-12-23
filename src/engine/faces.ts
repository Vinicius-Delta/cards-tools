import * as THREE from 'three';
import { FACE_H, FACE_W } from '../cards/kit';
import type { Typeface } from './fonts';
import type { CardSpec } from './types';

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

/** Back overlay: ink line art on transparent, composited over the holographic base. */
export function drawBack(back: CardSpec['back'], maxAniso: number, brand: string, type: Typeface): THREE.CanvasTexture {
  const { canvas, ctx } = makeFaceCanvas();
  const ink = 'rgba(28,30,48,0.9)';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;

  if (back.pattern === 'grid') {
    const cols = 5;
    const rows = 6;
    const size = 118;
    const gap = 34;
    const gridW = cols * size + (cols - 1) * gap;
    const gridH = rows * size + (rows - 1) * gap;
    const x0 = (FACE_W - gridW) / 2;
    const y0 = (FACE_H - gridH) / 2 - 20;
    ctx.lineWidth = 5;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r === 2 || r === 3) && (c === 2 || c === 3)) continue;
        ctx.beginPath();
        ctx.roundRect(x0 + c * (size + gap), y0 + r * (size + gap), size, size, 22);
        ctx.stroke();
      }
    }
    ctx.textAlign = 'center';
    ctx.font = '300 220px Gelasio, Georgia, serif';
    ctx.fillText('?', FACE_W / 2, y0 + gridH / 2 + 80);
  } else {
    // Dashed circles with "?" like the reference's green card: 4 + 3.
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 12]);
    ctx.textAlign = 'center';
    ctx.font = '300 64px Gelasio, Georgia, serif';
    const r = 82;
    const rowsDef = [
      { y: 620, n: 4 },
      { y: 860, n: 3 },
    ];
    for (const row of rowsDef) {
      for (let i = 0; i < row.n; i++) {
        const x = FACE_W / 2 + (i - (row.n - 1) / 2) * 250;
        ctx.beginPath();
        ctx.arc(x, row.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillText('?', x, row.y + 22);
      }
    }
    ctx.setLineDash([]);
  }

  ctx.textAlign = 'left';
  ctx.font = type.body(600, 30);
  ctx.fillText(brand.toUpperCase(), 72, 100);
  ctx.fillText(back.label.toUpperCase(), 72, FACE_H - 70);
  return toTexture(canvas, false, maxAniso);
}
