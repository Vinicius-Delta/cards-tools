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

/** How far the cards at rest reach into the two ends, as fractions of the picture's height. */
export interface Room {
  /** Top of the opening's stack, under the words of a tall video. */
  stackTop: number;
  /** Top and bottom of the closing's grid. */
  gridTop: number;
  gridBottom: number;
}

/**
 * Screen-space layer (header, captions, intro/outro text) drawn with Canvas2D and composited
 * over the 3D scene by a full-screen quad, so it ends up in exported frames too.
 */
export const LIGHT_SHELL: ShellColors = { strong: '#1f1e1c', text: '#2b2a28', muted: '#8a8680' };
export const DARK_SHELL: ShellColors = { strong: '#f4f2ee', text: '#ecebe7', muted: '#9a968e' };

/** `a` with `k` of the way to `b`, both #rrggbb. */
function mixHex(a: string, b: string, k: number): string {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const [x, y] = [a, b].map((c) => parseInt(c.slice(1), 16));
  const at = (shift: number): number => Math.round(((x >> shift) & 255) * (1 - k) + ((y >> shift) & 255) * k);
  return `#${((at(16) << 16) | (at(8) << 8) | at(0)).toString(16).padStart(6, '0')}`;
}

export class Overlay {
  colors: ShellColors = LIGHT_SHELL;
  /** The words' colors on a "Full picture" opening's picture; null while there is none. */
  over: ShellColors | null = null;
  type: Typeface = typeface();
  /** The words of the header and the two ends as last drawn, for whoever checks that they fit. */
  spots: TextSpot[] = [];
  /** Words of the two ends that did not fit even at their smallest, and end in "…". */
  cut = new Set<TextSpot['key']>();
  room: Room = { stackTop: 1, gridTop: 1, gridBottom: 0 };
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

  /**
   * The words on lines no wider than `maxW`, at the largest size from `px` down to `least` whose
   * number of lines `fits`. Past that the rest is cut. Leaves the font set.
   */
  private fitted(
    key: TextSpot['key'],
    text: string,
    set: { font: (px: number) => string; px: number; least: number; step: number; maxW: number; fits: (lines: number, px: number) => boolean },
  ): { px: number; lines: string[] } {
    const { ctx } = this;
    const { font, least, step, maxW, fits } = set;
    let px = set.px;
    for (;;) {
      ctx.font = font(px);
      const lines = wrapLines(ctx, text, maxW);
      if (fits(lines.length, px) && lines.every((ln) => ctx.measureText(ln).width <= maxW)) return { px, lines };
      if (px <= least) break;
      px = Math.max(least, px - step);
    }
    const all = wrapLines(ctx, text, maxW);
    let n = all.length;
    while (n > 1 && !fits(n, px)) n--;
    const lines = all.slice(0, n).map((ln, i) => {
      let short = ln;
      let more = i === n - 1 && n < all.length;
      while (short && ctx.measureText(more ? `${short}…` : short).width > maxW) {
        short = short.slice(0, -1).trimEnd();
        more = true;
      }
      if (more) this.cut.add(key);
      return more ? `${short}…` : short;
    });
    return { px, lines };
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
    const kicker = intro.kicker.trim()
      ? this.fitted('intro.kicker', intro.kicker, { font: (px) => type.body(500, px), px: 40 * u * k, least: 30 * u, step: 2 * u, maxW, fits: (n) => n <= 3 })
      : null;
    const above = kicker ? 76 * u * k : 0;
    const rise = kicker ? (kicker.lines.length - 1) * kicker.px * 1.2 : 0;
    // under the header, which starts this video in the same column
    const ceiling = 0.13 * H + 90 * u;
    const topOf = (n: number, px: number): number => (H - above - (n * px * 104) / 94) / 2;
    // smaller until the headline fits the column in a handful of lines
    const head = this.fitted('intro.headline', intro.headline, {
      font: (px) => type.title(500, px),
      px: 94 * u * k,
      least: 44 * u,
      step: 2 * u,
      maxW,
      fits: (n, px) => (px <= 44 * u || n <= 5) && topOf(n, px) + (above ? 32 * u * k - rise - kicker!.px * 0.75 : px * 0.15) >= ceiling,
    });
    const step = (head.px * 104) / 94;
    const top = topOf(head.lines.length, head.px);
    if (intro.headlineAlpha > 0.001) {
      ctx.globalAlpha = intro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = type.title(500, head.px);
      head.lines.forEach((ln, i) => this.say('intro.headline', ln, x, top + above + head.px * 0.9 + i * step, head.px));
    }
    if (kicker && intro.kickerAlpha > 0.001) {
      ctx.globalAlpha = intro.kickerAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, kicker.px);
      kicker.lines.forEach((ln, i) => this.say('intro.kicker', ln, x, top + 32 * u * k - rise + i * kicker.px * 1.2, kicker.px));
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
  }

  /** "Big title": the headline large on the left, from the top down, with the stack in the corner below. */
  private bigIntro(intro: ShellState['intro'], W: number, H: number, u: number, k: number): void {
    const { ctx, colors: col, type } = this;
    const land = W > H;
    const x = (land ? 56 : 80) * u;
    const maxW = land ? 1130 * u : W - 150 * u;
    ctx.textAlign = 'left';
    if (intro.headlineAlpha > 0.001) {
      const first = (land ? 0.45 : 0.27) * H;
      const floor = land ? 0.92 * H : this.room.stackTop * H - 32 * u;
      const head = this.fitted('intro.headline', intro.headline, {
        font: (px) => type.title(700, px),
        px: (land ? 156 : 176) * u * k,
        least: 56 * u,
        step: 4 * u,
        maxW,
        fits: (n, px) => first + (n - 1) * px * 1.07 + px * 0.2 <= floor,
      });
      // smaller words start higher, to stay under the kicker
      const top = first - Math.max(0, (land ? 156 : 176) * u * k - head.px) * 0.6;
      ctx.globalAlpha = intro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = type.title(700, head.px);
      head.lines.forEach((ln, i) => this.say('intro.headline', ln, x, top + i * head.px * 1.07, head.px));
    }
    if (intro.kickerAlpha > 0.001 && intro.kicker.trim()) {
      const kicker = this.fitted('intro.kicker', intro.kicker, { font: (px) => type.body(500, px), px: 44 * u * k, least: 30 * u, step: 2 * u, maxW, fits: (n) => n <= 2 });
      const last = (land ? 0.275 : 0.168) * H;
      ctx.globalAlpha = intro.kickerAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, kicker.px);
      kicker.lines.forEach((ln, i) => this.say('intro.kicker', ln, x, last - (kicker.lines.length - 1 - i) * kicker.px * 1.2, kicker.px));
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
  }

  /** "Full picture": the words on the left, standing on the bottom of the frame. */
  private pictureIntro(intro: ShellState['intro'], W: number, H: number, u: number, k: number): void {
    const { ctx, type } = this;
    const col = this.over ?? this.colors;
    const land = W > H;
    const x = (land ? 56 : 80) * u;
    const maxW = land ? 1150 * u : W - 160 * u;
    const last = (land ? 0.91 : 0.9) * H;
    ctx.textAlign = 'left';
    const head = this.fitted('intro.headline', intro.headline, {
      font: (px) => type.title(600, px),
      px: (land ? 108 : 112) * u * k,
      least: 48 * u,
      step: 2 * u,
      maxW,
      fits: (n, px) => n <= (land ? 4 : 5) && last - (n - 1) * px * 1.1 - px >= (land ? 0.3 : 0.42) * H,
    });
    const first = last - (head.lines.length - 1) * head.px * 1.1;
    if (intro.headlineAlpha > 0.001) {
      ctx.globalAlpha = intro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = type.title(600, head.px);
      head.lines.forEach((ln, i) => this.say('intro.headline', ln, x, first + i * head.px * 1.1, head.px));
    }
    if (intro.kickerAlpha > 0.001 && intro.kicker.trim()) {
      const kicker = this.fitted('intro.kicker', intro.kicker, { font: (px) => type.body(500, px), px: 46 * u * k, least: 30 * u, step: 2 * u, maxW, fits: (n) => n <= 2 });
      const foot = first - head.px * 0.95 - 18 * u;
      ctx.globalAlpha = intro.kickerAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, kicker.px);
      kicker.lines.forEach((ln, i) => this.say('intro.kicker', ln, x, foot - (kicker.lines.length - 1 - i) * kicker.px * 1.2, kicker.px));
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
  }

  /** "Before / after" and "Mosaic": the words under the pictures, or beside them in a wide video. */
  private underIntro(intro: ShellState['intro'], W: number, H: number, u: number, k: number): void {
    const { ctx, colors: col, type } = this;
    const land = W > H;
    const beside = land && intro.template === 'compare';
    const x = (land ? 56 : intro.template === 'mosaic' ? 56 : 72) * u;
    const maxW = beside ? 690 * u : W - 2 * x;
    // the first line of the headline, and the room under the pictures
    const first = (beside ? 0.42 : land ? 0.84 : intro.template === 'mosaic' ? 0.89 : 0.877) * H;
    const most = beside ? 0.9 : 0.96;
    ctx.textAlign = 'left';
    const head = this.fitted('intro.headline', intro.headline, {
      font: (px) => type.title(600, px),
      px: 74 * u * k,
      least: 40 * u,
      step: 2 * u,
      maxW,
      fits: (n, px) => n <= (beside ? 5 : land ? 2 : 3) && first + (n - 1) * px * 1.18 + px * 0.2 <= most * H,
    });
    if (intro.headlineAlpha > 0.001) {
      ctx.globalAlpha = intro.headlineAlpha;
      ctx.fillStyle = col.text;
      ctx.font = type.title(600, head.px);
      head.lines.forEach((ln, i) => this.say('intro.headline', ln, x, first + i * head.px * 1.18, head.px));
    }
    if (intro.kickerAlpha > 0.001 && intro.kicker.trim()) {
      const kicker = this.fitted('intro.kicker', intro.kicker, { font: (px) => type.body(500, px), px: 40 * u * k, least: 28 * u, step: 2 * u, maxW, fits: (n) => n === 1 });
      ctx.globalAlpha = intro.kickerAlpha;
      ctx.fillStyle = col.muted;
      ctx.font = type.body(500, kicker.px);
      this.say('intro.kicker', kicker.lines[0] ?? '', x, first - head.px * 0.95 - 14 * u, kicker.px);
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
    this.cut.clear();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    const land = W > H;
    const column = land ? columnOf(W, H, u) : null;
    const head = this.header(s);
    ctx.textAlign = 'left';
    ctx.globalAlpha = head.alpha;
    ctx.fillStyle = this.over ? mixHex(col.strong, this.over.strong, s.cover) : col.strong;
    ctx.font = type.title(700, head.px);
    this.say('header.brand', head.lead.text, head.lead.x, head.lead.y, head.px);
    ctx.fillStyle = this.over ? mixHex(col.muted, this.over.muted, s.cover) : col.muted;
    ctx.font = type.body(400, head.px);
    this.say('header.suffix', head.suffix.text, head.suffix.x, head.suffix.y, head.px);
    ctx.textAlign = 'center';
    ctx.globalAlpha = 1;

    const maxW = Math.min(0.86 * W, 980 * u);

    // Intro block: over the stack, or beside it in a wide video.
    const words = s.intro.kickerAlpha > 0.001 || s.intro.headlineAlpha > 0.001;
    if (s.intro.template === 'big') {
      if (words) this.bigIntro(s.intro, W, H, u, k);
    } else if (s.intro.template === 'picture') {
      if (words) this.pictureIntro(s.intro, W, H, u, k);
    } else if (s.intro.template === 'compare' || s.intro.template === 'mosaic') {
      if (words) this.underIntro(s.intro, W, H, u, k);
    } else if (land) {
      if (s.intro.kickerAlpha > 0.001 || s.intro.headlineAlpha > 0.001) this.sideIntro(s.intro, H, u, k);
    } else {
      if (s.intro.kickerAlpha > 0.001 && s.intro.kicker.trim()) {
        // a second line goes above the first, under the header
        const kicker = this.fitted('intro.kicker', s.intro.kicker, { font: (px) => type.body(500, px), px: 40 * u * k, least: 30 * u, step: 2 * u, maxW, fits: (n) => n <= 3 });
        ctx.globalAlpha = s.intro.kickerAlpha;
        ctx.fillStyle = col.muted;
        kicker.lines.forEach((ln, i) => this.say('intro.kicker', ln, W / 2, 0.195 * H - (kicker.lines.length - 1 - i) * kicker.px * 1.2, kicker.px));
      }
      if (s.intro.headlineAlpha > 0.001) {
        const floor = this.room.stackTop * H - 24 * u;
        const head = this.fitted('intro.headline', s.intro.headline, {
          font: (px) => type.title(500, px),
          px: 94 * u * k,
          least: 48 * u,
          step: 2 * u,
          maxW,
          fits: (n, px) => 0.26 * H + (n - 1) * ((px * 104) / 94) + px * 0.2 <= floor,
        });
        ctx.globalAlpha = s.intro.headlineAlpha;
        ctx.fillStyle = col.text;
        head.lines.forEach((ln, i) => this.say('intro.headline', ln, W / 2, 0.26 * H + (i * head.px * 104) / 94, head.px));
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
      // between the header and the grid: more lines start higher, then they get smaller
      const floor = this.room.gridTop * H - 20 * u;
      const ceiling = 0.058 * H + 24 * u;
      const firstOf = (n: number, px: number): number => Math.min(0.135 * H, floor - (n - 1) * ((px * 76) / 66) - px * 0.2);
      const head = this.fitted('outro.headline', s.outro.headline, {
        font: (px) => type.title(500, px),
        px: 66 * u * k,
        least: 40 * u,
        step: 2 * u,
        maxW,
        fits: (n, px) => firstOf(n, px) - px * 0.75 >= ceiling,
      });
      const first = firstOf(head.lines.length, head.px);
      ctx.globalAlpha = s.outro.headlineAlpha;
      ctx.fillStyle = col.text;
      head.lines.forEach((ln, i) => this.say('outro.headline', ln, W / 2, first + (i * head.px * 76) / 66, head.px));
    }
    if (s.outro.ctaAlpha > 0.001) {
      ctx.globalAlpha = s.outro.ctaAlpha;
      // a wide frame is short, so the two lines need a bigger share of its height
      const leadY = (land ? 0.85 : 0.862) * H;
      const floor = this.room.gridBottom * H + 16 * u;
      const lead = this.fitted('outro.lead', s.outro.lead, {
        font: (px) => type.body(500, px),
        px: 36 * u * k,
        least: 28 * u,
        step: 2 * u,
        maxW,
        fits: (n, px) => n === 1 || (n === 2 && leadY - px * 1.95 >= floor),
      });
      ctx.fillStyle = col.muted;
      lead.lines.forEach((ln, i) => this.say('outro.lead', ln, W / 2, leadY - (lead.lines.length - 1 - i) * lead.px * 1.2, lead.px));
      const url = this.fitted('outro.url', s.outro.url, { font: (px) => type.body(600, px), px: 54 * u * k, least: 32 * u, step: 2 * u, maxW, fits: (n) => n === 1 });
      ctx.fillStyle = col.text;
      this.say('outro.url', url.lines[0] ?? '', W / 2, (land ? 0.918 : 0.9) * H, url.px);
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
