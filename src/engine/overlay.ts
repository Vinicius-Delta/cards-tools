import * as THREE from 'three';
import { typeface, type Typeface } from './fonts';
import type { ShellState } from './timeline';
import type { ShellColors } from './types';


export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(test).width > maxW) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Screen-space layer (header, captions, intro/outro text) drawn with Canvas2D and composited
 * over the 3D scene by a full-screen quad, so it ends up in exported frames too.
 */
export const LIGHT_SHELL: ShellColors = { strong: '#1f1e1c', text: '#2b2a28', muted: '#8a8680' };
export const DARK_SHELL: ShellColors = { strong: '#f4f2ee', text: '#ecebe7', muted: '#9a968e' };

export class Overlay {
  colors: ShellColors = LIGHT_SHELL;
  type: Typeface = typeface();
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly canvas = document.createElement('canvas');
  // CPU-backed for deterministic rasterization (see makeFaceCanvas).
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private texture: THREE.CanvasTexture;
  private readonly material: THREE.MeshBasicMaterial;

  constructor() {
    this.canvas.width = 4;
    this.canvas.height = 4;
    this.texture = this.makeTexture();
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material));
  }

  private makeTexture(): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(this.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }

  resize(w: number, h: number): void {
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.texture.dispose();
    this.texture = this.makeTexture();
    this.material.map = this.texture;
    this.material.needsUpdate = true;
  }

  draw(s: ShellState): void {
    const { ctx, colors: col, type } = this;
    const k = type.k; // text size for headlines and captions; the header stays put
    const W = this.canvas.width;
    const H = this.canvas.height;
    const u = Math.min(W, H) / 1080;
    // in 16:9 the caption sits right under the card, so it can shrink but not grow
    const kc = W > H ? Math.min(1, k) : k;
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    // Header: bold brand + regular grey suffix, centered.
    {
      const px = 46 * u;
      // with one of the two left empty, the other sits alone in the middle
      const brand = s.header.brand.trim();
      const suffix = s.header.suffix.trim();
      const lead = brand && suffix ? brand + ' ' : brand;
      ctx.font = type.title(700, px);
      const brandW = ctx.measureText(lead).width;
      ctx.font = type.body(400, px);
      const sufW = ctx.measureText(suffix).width;
      const x0 = W / 2 - (brandW + sufW) / 2;
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
      ctx.fillStyle = col.strong;
      ctx.font = type.title(700, px);
      ctx.fillText(lead, x0, 0.058 * H);
      ctx.fillStyle = col.muted;
      ctx.font = type.body(400, px);
      ctx.fillText(suffix, x0 + brandW, 0.058 * H);
      ctx.textAlign = 'center';
    }

    const maxW = Math.min(0.86 * W, 980 * u);
    const land = W > H;

    // Intro block.
    if (s.intro.kickerAlpha > 0.001) {
      ctx.globalAlpha = s.intro.kickerAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, 40 * u * k);
      ctx.fillText(s.intro.kicker, W / 2, (land ? 0.175 : 0.195) * H);
    }
    if (s.intro.headlineAlpha > 0.001) {
      ctx.globalAlpha = s.intro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = type.title(500, 94 * u * k);
      wrapLines(ctx, s.intro.headline, maxW).forEach((ln, i) => ctx.fillText(ln, W / 2, (land ? 0.275 : 0.26) * H + i * 104 * u * k));
    }

    // Captions under the stage (kicker + bold line), cross-fading. Wide cards reach lower.
    const capY = (land ? 0.88 : 0.85) * H;
    for (const c of s.captions) {
      ctx.globalAlpha = c.alpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, 36 * u * kc);
      ctx.fillText(c.kicker, W / 2, capY - (land ? 56 : 64) * u); // fixed pixel gap so 16:9 doesn't crowd the line
      ctx.fillStyle = col.text;
      ctx.font = type.body(600, 50 * u * kc);
      wrapLines(ctx, c.line, maxW).forEach((ln, i) => ctx.fillText(ln, W / 2, capY + i * 58 * u * kc));
    }

    // Outro: headline on top, CTA below the grid.
    if (s.outro.headlineAlpha > 0.001) {
      ctx.globalAlpha = s.outro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = type.title(500, 66 * u * k);
      wrapLines(ctx, s.outro.headline, maxW).forEach((ln, i) => ctx.fillText(ln, W / 2, 0.135 * H + i * 76 * u * k));
    }
    if (s.outro.ctaAlpha > 0.001) {
      ctx.globalAlpha = s.outro.ctaAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, 36 * u * k);
      // a wide frame is short, so the two lines need a bigger share of its height
      ctx.fillText(s.outro.lead, W / 2, (land ? 0.85 : 0.862) * H);
      ctx.fillStyle = col.text;
      ctx.font = type.body(600, 54 * u * k);
      ctx.fillText(s.outro.url, W / 2, (land ? 0.918 : 0.9) * H);
    }
    ctx.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }

  render(renderer: THREE.WebGLRenderer): void {
    const prev = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prev;
  }
}
