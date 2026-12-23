import * as THREE from 'three';
import type { ShellState } from './timeline';

const SANS = 'Figtree, "Segoe UI", "Helvetica Neue", Arial, sans-serif';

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
export interface ShellColors {
  /** Brand name in the header. */
  strong: string;
  /** Caption line, headlines, CTA url. */
  text: string;
  /** Header suffix, kickers, CTA lead. */
  muted: string;
}

export const LIGHT_SHELL: ShellColors = { strong: '#1f1e1c', text: '#2b2a28', muted: '#8a8680' };
export const DARK_SHELL: ShellColors = { strong: '#f4f2ee', text: '#ecebe7', muted: '#9a968e' };

export class Overlay {
  colors: ShellColors = LIGHT_SHELL;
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
    const { ctx, colors: col } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const u = Math.min(W, H) / 1080;
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    // Header: bold brand + regular grey suffix, centered.
    {
      const px = 46 * u;
      ctx.font = `700 ${px}px ${SANS}`;
      const brandW = ctx.measureText(s.header.brand + ' ').width;
      ctx.font = `400 ${px}px ${SANS}`;
      const sufW = ctx.measureText(s.header.suffix).width;
      const x0 = W / 2 - (brandW + sufW) / 2;
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
      ctx.fillStyle = col.strong;
      ctx.font = `700 ${px}px ${SANS}`;
      ctx.fillText(s.header.brand + ' ', x0, 0.058 * H);
      ctx.fillStyle = col.muted;
      ctx.font = `400 ${px}px ${SANS}`;
      ctx.fillText(s.header.suffix, x0 + brandW, 0.058 * H);
      ctx.textAlign = 'center';
    }

    const maxW = Math.min(0.86 * W, 980 * u);
    const land = W > H;

    // Intro block.
    if (s.intro.kickerAlpha > 0.001) {
      ctx.globalAlpha = s.intro.kickerAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = `500 ${40 * u}px ${SANS}`;
      ctx.fillText(s.intro.kicker, W / 2, (land ? 0.175 : 0.195) * H);
    }
    if (s.intro.headlineAlpha > 0.001) {
      ctx.globalAlpha = s.intro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = `500 ${94 * u}px ${SANS}`;
      wrapLines(ctx, s.intro.headline, maxW).forEach((ln, i) => ctx.fillText(ln, W / 2, (land ? 0.275 : 0.26) * H + i * 104 * u));
    }

    // Captions under the stage (kicker + bold line), cross-fading.
    for (const c of s.captions) {
      ctx.globalAlpha = c.alpha;
      ctx.fillStyle = col.muted;
      ctx.font = `500 ${36 * u}px ${SANS}`;
      ctx.fillText(c.kicker, W / 2, 0.85 * H - 64 * u); // fixed pixel gap so 16:9 doesn't crowd the line
      ctx.fillStyle = col.text;
      ctx.font = `600 ${50 * u}px ${SANS}`;
      wrapLines(ctx, c.line, maxW).forEach((ln, i) => ctx.fillText(ln, W / 2, 0.85 * H + i * 58 * u));
    }

    // Outro: headline on top, CTA below the grid.
    if (s.outro.headlineAlpha > 0.001) {
      ctx.globalAlpha = s.outro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = `500 ${66 * u}px ${SANS}`;
      wrapLines(ctx, s.outro.headline, maxW).forEach((ln, i) => ctx.fillText(ln, W / 2, 0.135 * H + i * 76 * u));
    }
    if (s.outro.ctaAlpha > 0.001) {
      ctx.globalAlpha = s.outro.ctaAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = `500 ${36 * u}px ${SANS}`;
      ctx.fillText(s.outro.lead, W / 2, 0.862 * H);
      ctx.fillStyle = col.text;
      ctx.font = `600 ${54 * u}px ${SANS}`;
      ctx.fillText(s.outro.url, W / 2, 0.9 * H);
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
