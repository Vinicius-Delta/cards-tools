/**
 * The "Grid" closing of a long deck: columns of the deck's cards that drift up and down behind the
 * words. Each column is drawn once, as one tall picture, and a frame only moves those pictures, so
 * a deck of any length plays as lightly as a short one.
 */
import * as THREE from 'three';

/** From this many cards on the grid's cards are too small to read, and the wall takes its place. */
export const WALL_FROM = 13;

export interface WallShape {
  cols: number;
  /** How far a column drifts in a second, in heights of the frame. */
  speed: number;
  /** The wall shows in full between these, in heights of the frame; above and below are the words. */
  top: number;
  bottom: number;
}

export function wallShape(aspect: number): WallShape {
  if (aspect < 0.7) return { cols: 4, speed: 0.078, top: 0.24, bottom: 0.73 };
  if (aspect < 1.2) return { cols: 5, speed: 0.09, top: 0.25, bottom: 0.7 };
  return { cols: 7, speed: 0.111, top: 0.27, bottom: 0.68 };
}

/** A card as it is drawn on the wall. */
export interface WallFace {
  canvas: HTMLCanvasElement;
  /** Its corner radius, in its own pixels. */
  radius: number;
}

const SPACE = 0.07;

const VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// The colors pass through as the canvas has them. Toward the top and the bottom the cards fade into
// whatever is behind, which leaves the words their room on any background.
const FRAGMENT = `
uniform sampler2D map;
uniform float height;
uniform float strip;
uniform float offset;
uniform float alpha;
uniform float top;
uniform float bottom;
varying vec2 vUv;
void main() {
  float y = 1.0 - vUv.y;
  float veil = 0.0;
  if (y < top) {
    float p = y / top;
    veil = p < 0.72 ? mix(1.0, 0.97, p / 0.72) : mix(0.97, 0.0, (p - 0.72) / 0.28);
  } else if (y > bottom) {
    float p = (y - bottom) / (1.0 - bottom);
    veil = p < 0.34 ? mix(0.0, 0.95, p / 0.34) : mix(0.95, 1.0, clamp((p - 0.34) / 0.16, 0.0, 1.0));
  }
  vec4 c = texture2D(map, vec2(vUv.x, 1.0 - (y * height + offset) / strip));
  gl_FragColor = vec4(c.rgb, c.a * alpha * (1.0 - veil));
}`;

interface Column {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  texture: THREE.CanvasTexture;
  /** Where the column is at the start, and which way it goes. */
  start: number;
  way: 1 | -1;
}

export class CardWall {
  private readonly scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  /** Each card at the size it has on the wall, with its shadow. */
  private readonly tiles = new Map<number, HTMLCanvasElement>();
  private columns: Column[] = [];
  private width = 0;
  private height = 0;
  private shape = wallShape(1);

  constructor(
    private readonly count: number,
    /** A card's width over its height. */
    private readonly ratio: number,
    /** How long the wall drifts, in seconds: as much of it is drawn as comes into sight. */
    private readonly seconds: number,
  ) {}

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    this.free();
    this.tiles.clear();
    this.width = width;
    this.height = height;
    this.shape = wallShape(width / height);
    this.camera = new THREE.OrthographicCamera(0, width, height, 0, -1, 1);
  }

  private sizes(): { column: number; w: number; h: number; step: number; pad: number } {
    const column = this.width / this.shape.cols;
    const w = column * (1 - SPACE);
    const h = w / this.ratio;
    return { column, w, h, step: h + column * SPACE, pad: Math.ceil(h * 0.08) };
  }

  /** The cards of column `c`, as many as come into sight; a short deck goes round again. */
  private cards(c: number, most: number): number[] {
    const { step } = this.sizes();
    const seen = Math.ceil((this.height * (1 + this.shape.speed * this.seconds)) / step) + 2;
    const rows = Math.max(1, Math.min(seen, Math.floor(most / step)));
    return Array.from({ length: rows }, (_, k) => (c + k * this.shape.cols) % this.count);
  }

  private tile(i: number, face: (i: number) => WallFace): HTMLCanvasElement {
    const known = this.tiles.get(i);
    if (known) return known;
    const { w, h, pad } = this.sizes();
    const { canvas, radius } = face(i);
    const out = document.createElement('canvas');
    out.width = Math.ceil(w) + 2 * pad;
    out.height = Math.ceil(h) + 2 * pad;
    const ctx = out.getContext('2d')!;
    // a card with a shape of its own stands whole in its place
    const k = Math.min(w / canvas.width, h / canvas.height);
    const [cw, ch] = [canvas.width * k, canvas.height * k];
    const [x, y] = [pad + (w - cw) / 2, pad + (h - ch) / 2];
    const outline = (): void => {
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch, radius * k);
    };
    ctx.save();
    ctx.shadowColor = 'rgba(50,40,25,0.2)';
    ctx.shadowBlur = Math.max(3, h * 0.07);
    ctx.shadowOffsetY = Math.max(1, h * 0.03);
    ctx.fillStyle = '#211f1b';
    outline();
    ctx.fill();
    ctx.restore();
    outline();
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, x, y, cw, ch);
    this.tiles.set(i, out);
    return out;
  }

  /**
   * Draws `some` of the cards still to be drawn, ahead of the closing, so that its first frame has
   * little left to do.
   */
  ahead(face: (i: number) => WallFace, most: number, some: number): void {
    if (this.columns.length || !this.width) return;
    let left = some;
    for (let c = 0; c < this.shape.cols && left > 0; c++) {
      for (const i of this.cards(c, most)) {
        if (this.tiles.has(i)) continue;
        this.tile(i, face);
        if (--left <= 0) return;
      }
    }
  }

  private build(face: (i: number) => WallFace, most: number): void {
    const { column, step, pad } = this.sizes();
    const width = Math.ceil(column) + 2 * pad;
    for (let c = 0; c < this.shape.cols; c++) {
      const cards = this.cards(c, most);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = Math.round(cards.length * step);
      const ctx = canvas.getContext('2d')!;
      // the picture goes round: one card over its top and one under its foot, for their shadows
      for (let k = -1; k <= cards.length; k++) {
        const card = this.tile(cards[(k + cards.length) % cards.length], face);
        ctx.drawImage(card, pad + (column * SPACE) / 2 - pad, (k * canvas.height) / cards.length - pad);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.NoColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      texture.wrapT = THREE.RepeatWrapping;
      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          map: { value: texture },
          height: { value: this.height },
          strip: { value: canvas.height },
          offset: { value: 0 },
          alpha: { value: 1 },
          top: { value: this.shape.top },
          bottom: { value: this.shape.bottom },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, this.height), material);
      mesh.position.set((c + 0.5) * column, this.height / 2, 0);
      this.scene.add(mesh);
      const cardStep = canvas.height / cards.length;
      this.columns.push({ mesh, texture, start: (c % 2) * cardStep * 0.5 + (c % 3) * cardStep * 0.17, way: c % 2 ? -1 : 1 });
    }
  }

  /** Puts the wall over what the renderer has drawn, `time` seconds into its drift. */
  render(renderer: THREE.WebGLRenderer, face: (i: number) => WallFace, time: number, alpha: number): void {
    if (!this.columns.length) this.build(face, renderer.capabilities.maxTextureSize);
    for (const { mesh, start, way } of this.columns) {
      const { offset, alpha: a } = mesh.material.uniforms;
      offset.value = start + way * time * this.shape.speed * this.height;
      a.value = alpha;
    }
    const prev = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prev;
  }

  private free(): void {
    for (const { mesh, texture } of this.columns) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      texture.dispose();
    }
    this.columns = [];
  }

  dispose(): void {
    this.free();
    this.tiles.clear();
  }
}
