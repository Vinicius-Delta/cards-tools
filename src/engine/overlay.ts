import * as THREE from 'three';
import { typeface, type Typeface } from './fonts';
import { CARD_SHAPES } from './layout';
import type { ShellState } from './timeline';
import type { ChromeSpot, ShellColors } from './types';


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

interface Column {
  x: number;
  w: number;
}

/** A line of words in the picture, in its pixels. */
export interface TextSpot {
  key: 'header.brand' | 'header.suffix' | 'intro.kicker' | 'intro.headline' | 'outro.headline' | 'outro.lead' | 'outro.url';
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The free column of a wide video, left of the resting card. */
function columnOf(W: number, H: number, u: number): Column {
  const shape = CARD_SHAPES['16:9'];
  const cardLeft = shape.stageNX * W - (shape.fillH * H * (shape.w / shape.h)) / 2;
  return { x: 56 * u, w: cardLeft - 56 * u - 36 * u };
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
  /** The words of the header and the two ends as last drawn, for whoever checks that they fit. */
  spots: TextSpot[] = [];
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

  /** The canvas the words were last drawn on. */
  get picture(): HTMLCanvasElement {
    return this.canvas;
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

  /** Draws a line with the font and alignment in use, and remembers where it went. */
  private say(key: TextSpot['key'], text: string, x: number, y: number, px: number): void {
    const { ctx } = this;
    ctx.fillText(text, x, y);
    if (!text.trim() || ctx.globalAlpha < 0.5) return;
    const w = ctx.measureText(text).width;
    this.spots.push({ key, x: ctx.textAlign === 'center' ? x - w / 2 : x, y: y - px * 0.75, w, h: px * 0.95 });
  }

  /** A caption in the column of a wide video, ending near the bottom of the card. */
  private sideCaption(c: { kicker: string; line: string }, column: Column, H: number, u: number, k: number): void {
    const { ctx, colors: col, type } = this;
    ctx.textAlign = 'left';
    // smaller until the words fit the column in a handful of lines
    let size = 52 * u * k;
    let lines: string[] = [];
    for (;;) {
      ctx.font = type.body(600, size);
      lines = wrapLines(ctx, c.line, column.w);
      if (size <= 26 * u || (lines.length <= 5 && lines.every((ln) => ctx.measureText(ln).width <= column.w))) break;
      size -= 2 * u;
    }
    const step = size * 1.18;
    const first = 0.88 * H - (lines.length - 1) * step;
    ctx.fillStyle = col.text;
    lines.forEach((ln, i) => ctx.fillText(ln, column.x, first + i * step));
    ctx.fillStyle = col.muted;
    ctx.font = type.body(500, 32 * u * k);
    const above = wrapLines(ctx, c.kicker, column.w);
    above.forEach((ln, i) => ctx.fillText(ln, column.x, first - size - 18 * u - (above.length - 1 - i) * 38 * u * k));
    ctx.textAlign = 'center';
  }

  /** The opening's words in a wide video: a column on the left, level with the stack on the right. */
  private sideIntro(intro: ShellState['intro'], H: number, u: number, k: number): void {
    const { ctx, colors: col, type } = this;
    const x = 56 * u;
    const maxW = 640 * u;
    ctx.textAlign = 'left';
    // smaller until the headline fits the column in a handful of lines
    let size = 94 * u * k;
    let lines: string[] = [];
    for (;;) {
      ctx.font = type.title(500, size);
      lines = wrapLines(ctx, intro.headline, maxW);
      if (size <= 44 * u || (lines.length <= 5 && lines.every((ln) => ctx.measureText(ln).width <= maxW))) break;
      size -= 2 * u;
    }
    const step = (size * 104) / 94;
    const above = intro.kicker.trim() ? 76 * u * k : 0;
    const top = (H - above - lines.length * step) / 2;
    if (intro.headlineAlpha > 0.001) {
      ctx.globalAlpha = intro.headlineAlpha;
      ctx.fillStyle = col.text;
      lines.forEach((ln, i) => this.say('intro.headline', ln, x, top + above + size * 0.9 + i * step, size));
    }
    if (above && intro.kickerAlpha > 0.001) {
      ctx.globalAlpha = intro.kickerAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, 40 * u * k);
      const kicker = wrapLines(ctx, intro.kicker, maxW);
      kicker.forEach((ln, i) => this.say('intro.kicker', ln, x, top + 32 * u * k - (kicker.length - 1 - i) * 48 * u * k, 40 * u * k));
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
  }

  /**
   * Header: bold brand + regular grey suffix, centered. In a wide video it moves to the column on
   * the left while the cards show, on two lines if one does not fit there.
   */
  private header(s: ShellState): { px: number; alpha: number; lead: { text: string; x: number; y: number }; suffix: { text: string; x: number; y: number } } {
    const { ctx, type } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const u = Math.min(W, H) / 1080;
    const column = W > H ? columnOf(W, H, u) : null;
    const side = column ? s.side : 0;
    // with one of the two left empty, the other sits alone in the middle
    const brand = s.header.brand.trim();
    const suffix = s.header.suffix.trim();
    const lead = brand && suffix ? brand + ' ' : brand;
    const full = 46 * u;
    ctx.font = type.title(700, full);
    const leadW = ctx.measureText(lead).width;
    const brandW = ctx.measureText(brand).width;
    ctx.font = type.body(400, full);
    const sufW = ctx.measureText(suffix).width;
    const two = !!column && !!brand && !!suffix && leadW + sufW > column.w;
    const fit = column ? Math.min(1, column.w / Math.max(1, two ? Math.max(brandW, sufW) : leadW + sufW)) : 1;
    const mix = (a: number, b: number): number => a + (b - a) * side;
    const px = mix(full, full * fit);
    const k0 = px / full;
    const x0 = W / 2 - (leadW + sufW) / 2;
    const y0 = 0.058 * H;
    const left = column?.x ?? 0;
    const top = 0.13 * H;
    return {
      px,
      alpha: column ? s.headerAlpha : 1,
      lead: { text: lead, x: mix(x0, left), y: mix(y0, top) },
      suffix: { text: suffix, x: mix(x0 + leadW, two ? left : left + leadW * k0), y: mix(y0, two ? top + px * 1.15 : top) },
    };
  }

  /** Where the header's two parts are in the picture of `s`, as fractions of it. */
  headerSpots(s: ShellState): ChromeSpot[] {
    const { ctx, type } = this;
    const head = this.header(s);
    if (head.alpha < 0.3) return [];
    const { width: W, height: H } = this.canvas;
    const spot = (key: 'brand' | 'suffix', part: { text: string; x: number; y: number }, font: string): ChromeSpot[] => {
      ctx.font = font;
      const words = part.text.trim();
      if (!words) return [];
      return [{ key, x: part.x / W, y: (part.y - head.px * 0.82) / H, w: ctx.measureText(words).width / W, h: (head.px * 1.08) / H }];
    };
    return [...spot('brand', head.lead, type.title(700, head.px)), ...spot('suffix', head.suffix, type.body(400, head.px))];
  }

  draw(s: ShellState): void {
    const { ctx, colors: col, type } = this;
    const k = type.k; // text size for headlines and captions; the header stays put
    const W = this.canvas.width;
    const H = this.canvas.height;
    const u = Math.min(W, H) / 1080;
    ctx.clearRect(0, 0, W, H);
    this.spots = [];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    const land = W > H;
    const column = land ? columnOf(W, H, u) : null;
    const head = this.header(s);
    ctx.textAlign = 'left';
    ctx.globalAlpha = head.alpha;
    ctx.fillStyle = col.strong;
    ctx.font = type.title(700, head.px);
    this.say('header.brand', head.lead.text, head.lead.x, head.lead.y, head.px);
    ctx.fillStyle = col.muted;
    ctx.font = type.body(400, head.px);
    this.say('header.suffix', head.suffix.text, head.suffix.x, head.suffix.y, head.px);
    ctx.textAlign = 'center';
    ctx.globalAlpha = 1;

    const maxW = Math.min(0.86 * W, 980 * u);

    // Intro block: over the stack, or beside it in a wide video.
    if (land) {
      if (s.intro.kickerAlpha > 0.001 || s.intro.headlineAlpha > 0.001) this.sideIntro(s.intro, H, u, k);
    } else {
      if (s.intro.kickerAlpha > 0.001) {
        ctx.globalAlpha = s.intro.kickerAlpha;
        ctx.fillStyle = col.muted;
        ctx.font = type.body(500, 40 * u * k);
        this.say('intro.kicker', s.intro.kicker, W / 2, 0.195 * H, 40 * u * k);
      }
      if (s.intro.headlineAlpha > 0.001) {
        ctx.globalAlpha = s.intro.headlineAlpha;
        ctx.fillStyle = col.text;
        ctx.font = type.title(500, 94 * u * k);
        wrapLines(ctx, s.intro.headline, maxW).forEach((ln, i) => this.say('intro.headline', ln, W / 2, 0.26 * H + i * 104 * u * k, 94 * u * k));
      }
    }

    // Captions (kicker + bold line), cross-fading: under the card, or beside it in a wide video.
    for (const c of s.captions) {
      ctx.globalAlpha = c.alpha;
      if (column) this.sideCaption(c, column, H, u, k);
      else {
        const capY = 0.85 * H;
        ctx.fillStyle = col.muted;
        ctx.font = type.body(500, 36 * u * k);
        ctx.fillText(c.kicker, W / 2, capY - 64 * u);
        ctx.fillStyle = col.text;
        ctx.font = type.body(600, 50 * u * k);
        wrapLines(ctx, c.line, maxW).forEach((ln, i) => ctx.fillText(ln, W / 2, capY + i * 58 * u * k));
      }
    }

    // Outro: headline on top, CTA below the grid.
    if (s.outro.headlineAlpha > 0.001) {
      ctx.globalAlpha = s.outro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = type.title(500, 66 * u * k);
      wrapLines(ctx, s.outro.headline, maxW).forEach((ln, i) => this.say('outro.headline', ln, W / 2, 0.135 * H + i * 76 * u * k, 66 * u * k));
    }
    if (s.outro.ctaAlpha > 0.001) {
      ctx.globalAlpha = s.outro.ctaAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, 36 * u * k);
      // a wide frame is short, so the two lines need a bigger share of its height
      this.say('outro.lead', s.outro.lead, W / 2, (land ? 0.85 : 0.862) * H, 36 * u * k);
      ctx.fillStyle = col.text;
      ctx.font = type.body(600, 54 * u * k);
      this.say('outro.url', s.outro.url, W / 2, (land ? 0.918 : 0.9) * H, 54 * u * k);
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
