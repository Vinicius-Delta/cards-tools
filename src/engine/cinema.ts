/**
 * The screen-space layer a video takes over: it starts where the card rests, grows to the whole
 * frame, and goes back.
 */
import * as THREE from 'three';
import { easeInOutCubic } from './ease';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What lies over a card's picture and leaves as it grows. */
export interface Veil {
  /** Darkening that keeps the words readable, stretched over `box`. */
  shade(ctx: CanvasRenderingContext2D, box: Box): void;
  /** The card's words alone, on a transparent canvas of the card face's size. */
  words: HTMLCanvasElement;
}

export interface Screening {
  /** 0: the card at rest; 1: the whole frame. */
  grow: number;
  /** Where the card rests, and its corner radius, in frame pixels. */
  card: Box;
  radius: number;
  picture: CanvasImageSource;
  width: number;
  height: number;
  /** A second picture fading in over the first, on the way back to the cover. */
  over?: { picture: CanvasImageSource; alpha: number };
  /** Shown whole, over a blurred copy of itself, instead of filling the screen. */
  fit: boolean;
  veil: Veil | null;
}

/** A card's dive into its art: the card grows from where it rests to the whole frame, and back. */
export interface Plunge {
  /** 0: the card at rest; 1: the whole frame. */
  push: number;
  card: Box;
  radius: number;
  /** What the page shows behind, laid over everything else as the card comes closer. */
  behind: CanvasImageSource | string;
  paint(ctx: CanvasRenderingContext2D, box: Box, radius: number): void;
}

export class Cinema {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  /** Small copy of the picture: stretched back up it reads as a blur. */
  private readonly small = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private readonly material: THREE.MeshBasicMaterial;

  constructor() {
    this.canvas.width = 4;
    this.canvas.height = 4;
    this.texture = this.makeTexture();
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false });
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

  resize(w: number, h: number): void {
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.texture.dispose();
    this.texture = this.makeTexture();
    this.material.map = this.texture;
    this.material.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }

  private backdrop(s: Screening, box: Box, alpha: number): void {
    const { ctx, small } = this;
    small.width = 48;
    small.height = Math.max(1, Math.round((48 * box.h) / box.w));
    const g = small.getContext('2d')!;
    const k = Math.max(small.width / s.width, small.height / s.height);
    g.drawImage(s.picture, (small.width - s.width * k) / 2, (small.height - s.height * k) / 2, s.width * k, s.height * k);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, box.x, box.y, box.w, box.h);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.restore();
  }

  plunge(renderer: THREE.WebGLRenderer, s: Plunge): void {
    const { ctx } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const u = Math.min(W, H) / 1080;
    const e = s.push;
    const mix = (a: number, b: number): number => a + (b - a) * e;
    const box: Box = { x: mix(s.card.x, 0), y: mix(s.card.y, 0), w: mix(s.card.w, W), h: mix(s.card.h, H) };
    const radius = s.radius * (1 - e);

    ctx.clearRect(0, 0, W, H);
    // the page's words and the other cards give way to the background
    ctx.save();
    ctx.globalAlpha = Math.min(1, e * 1.6);
    if (typeof s.behind === 'string') {
      ctx.fillStyle = s.behind;
      ctx.fillRect(0, 0, W, H);
    } else ctx.drawImage(s.behind, 0, 0, W, H);
    ctx.restore();
    ctx.save();
    ctx.shadowColor = `rgba(20,14,40,${0.4 * (1 - e)})`;
    ctx.shadowBlur = 40 * u;
    ctx.shadowOffsetY = 14 * u;
    ctx.fillStyle = '#26235c';
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, radius);
    ctx.fill();
    ctx.restore();
    ctx.save();
    s.paint(ctx, box, radius);
    ctx.restore();
    this.show(renderer);
  }

  draw(renderer: THREE.WebGLRenderer, s: Screening): void {
    const { ctx } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const u = Math.min(W, H) / 1080;
    const e = easeInOutCubic(s.grow);
    const mix = (a: number, b: number): number => a + (b - a) * e;
    const box: Box = { x: mix(s.card.x, 0), y: mix(s.card.y, 0), w: mix(s.card.w, W), h: mix(s.card.h, H) };
    const radius = s.radius * (1 - e);

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = `rgba(12,12,14,${0.7 * e})`;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 40 * u;
    ctx.shadowOffsetY = 14 * u;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, radius);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, radius);
    ctx.clip();
    const cover = Math.max(box.w / s.width, box.h / s.height);
    const contain = Math.min(box.w / s.width, box.h / s.height);
    const k = s.fit ? mix(cover, contain) : cover;
    if (s.fit && e > 0) this.backdrop(s, box, e);
    const w = s.width * k;
    const h = s.height * k;
    const x = box.x + (box.w - w) / 2;
    const y = box.y + (box.h - h) / 2;
    ctx.drawImage(s.picture, x, y, w, h);
    if (s.over && s.over.alpha > 0) {
      ctx.globalAlpha = s.over.alpha;
      ctx.drawImage(s.over.picture, x, y, w, h);
      ctx.globalAlpha = 1;
    }

    const veil = s.veil;
    const a = Math.max(0, 1 - e * 2.2);
    if (veil && a > 0) {
      ctx.globalAlpha = a;
      veil.shade(ctx, box);
      // the top words stay with the top edge and the bottom ones with the bottom edge
      const { words } = veil;
      const scale = box.w / words.width;
      const half = words.height / 2;
      ctx.drawImage(words, 0, 0, words.width, half, box.x, box.y, box.w, half * scale);
      ctx.drawImage(words, 0, half, words.width, half, box.x, box.y + box.h - half * scale, box.w, half * scale);
    }
    ctx.restore();
    this.show(renderer);
  }

  /** Lays what is on the canvas over the picture already rendered. */
  private show(renderer: THREE.WebGLRenderer): void {
    this.texture.needsUpdate = true;
    const prev = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prev;
  }
}
