import * as THREE from 'three';
import { rendererFor, resolveData, resolveTimelineSpec } from '../cards';
import { animationsIn, type Animation } from '../cards/picture';
import type { CardType, FaceContext } from '../cards/types';
import { createCard, type Card } from './card';
import { clamp01 } from './ease';
import { drawBack, faceSize, makeFaceCanvas, toTexture } from './faces';
import { CARD_RADIUS, CARD_SHAPES, FOV, computeLayout, groundZ } from './layout';
import { typeface, type Typeface } from './fonts';
import { DARK_SHELL, LIGHT_SHELL, Overlay } from './overlay';
import { buildTimeline, type Timeline } from './timeline';
import type { DeckSpec } from './types';

const DEFAULT_BG = '#e7e4df';
/** A card stays long enough to show one loop of its animated picture, up to this many seconds. */
const LONGEST_LOOP = 8;

const luminance = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/** A card's front face: a canvas redrawn as a pure function of local time, uploaded when it changes. */
interface Face {
  type: CardType<Record<string, unknown>>;
  data: Record<string, unknown>;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  prepared: unknown;
  duration: number;
  /** Animated pictures on the face; empty for most cards. */
  animations: Animation[];
  lastKey: string;
}

/**
 * The whole composition: cards in a 3D scene plus a screen-space overlay. Everything is a pure
 * function of `t`, so live preview and frame-by-frame export share this path.
 * Call `prepare()` once (loads images) before the first `render`.
 */
export class DeckScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 100);
  private readonly cards: Card[];
  private readonly faces: Face[];
  private readonly overlay = new Overlay();
  private readonly type: Typeface;
  private timeline!: Timeline;
  private width = 0;
  private height = 0;
  private ready = false;

  constructor(
    private readonly spec: DeckSpec,
    maxAniso: number,
  ) {
    const bg = /^#[0-9a-f]{6}$/i.test(spec.background ?? '') ? spec.background! : DEFAULT_BG;
    this.scene.background = new THREE.Color(bg);
    this.overlay.colors = spec.shell ?? (luminance(bg) < 0.45 ? DARK_SHELL : LIGHT_SHELL);

    this.type = typeface(spec.fonts);
    this.overlay.type = this.type;

    this.faces = spec.cards.map((c) => {
      const type = rendererFor(c);
      const data = resolveData(c);
      const { canvas, ctx } = makeFaceCanvas(spec.format);
      return { type, data, canvas, ctx, tex: toTexture(canvas, true, maxAniso), prepared: null, duration: type.duration(data), animations: [], lastKey: '' };
    });

    const back = drawBack(spec.back, maxAniso, spec.format);
    const size = faceSize(spec.format);
    const shape = CARD_SHAPES[spec.format ?? '9:16'];
    this.cards = spec.cards.map((c, i) => {
      const face = this.faces[i];
      let sticker: Parameters<typeof createCard>[0]['sticker'];
      const sp = face.type.sticker;
      if (sp) {
        const rect = sp.rect(face.data, this.faceContext(i, face.ctx));
        const sc = document.createElement('canvas');
        sc.width = rect.w;
        sc.height = rect.h;
        const sctx = sc.getContext('2d')!;
        sp.draw(sctx, rect.w, rect.h, face.data, c.theme, this.type);
        const tex = new THREE.CanvasTexture(sc);
        tex.colorSpace = THREE.NoColorSpace;
        tex.anisotropy = maxAniso;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        sticker = { texture: tex, rect, faceW: size.w, faceH: size.h };
      }
      const card = createCard({
        width: shape.w,
        height: shape.h,
        radius: CARD_RADIUS,
        depth: 0.07,
        front: face.tex,
        back,
        sticker,
      });
      this.scene.add(card.group);
      return card;
    });

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 80),
      new THREE.ShadowMaterial({ color: 0x3a312a, opacity: 0.22 }),
    );
    ground.position.z = groundZ(spec.cards.length);
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const light = new THREE.DirectionalLight(0xffffff, 1.6);
    light.position.set(-0.4, 2.6, 8);
    light.castShadow = true;
    // Low-res map + large radius = wide, diffuse shadow.
    light.shadow.mapSize.set(512, 512);
    light.shadow.radius = 18;
    light.shadow.blurSamples = 25;
    light.shadow.bias = -0.0004;
    const sc = light.shadow.camera;
    // wide cards spread further, so the shadow covers more ground
    const reach = shape.w > shape.h ? 14 : 9;
    sc.left = -reach;
    sc.right = reach;
    sc.top = reach;
    sc.bottom = -reach;
    sc.near = 1;
    sc.far = 30;
    this.scene.add(light, light.target);

    this.setSize(1080, 1920);
  }

  /** Loads images and other assets the card types need. Must finish before `render`. */
  async prepare(): Promise<void> {
    await Promise.all(
      this.faces.map(async (f, i) => {
        const theme = this.spec.cards[i].theme;
        f.prepared = f.type.prepare ? await f.type.prepare(f.data, theme) : null;
        f.animations = animationsIn(f.prepared);
        f.duration = Math.max(f.duration, ...f.animations.map((a) => Math.min(a.length, LONGEST_LOOP)));
      }),
    );
    this.ready = true;
    // a loop may have lengthened its card
    this.retime();
  }

  get duration(): number {
    return this.timeline.duration;
  }

  /** When each part of the video is complete, for still pictures. */
  get rest(): Timeline['rest'] {
    return this.timeline.rest;
  }

  /** Global times for card i: landing, end of its reveal, and end of its hold. */
  cardTimes(i: number): { landing: number; revealed: number; holdEnd: number } {
    const tl = this.timeline;
    return { landing: tl.landing[i], revealed: tl.revealAt[i] + this.faces[i].duration, holdEnd: tl.holdEnd[i] };
  }

  /** Frees GPU resources; the scene cannot be used afterwards. */
  dispose(): void {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
        if (m instanceof THREE.ShaderMaterial) {
          for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
        }
        m.dispose();
      }
    });
    this.scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight) o.shadow.dispose();
    });
    for (const f of this.faces) f.tex.dispose();
    this.overlay.dispose();
  }

  get cardCount(): number {
    return this.faces.length;
  }

  typeOf(i: number): string {
    return this.spec.cards[i].type;
  }

  /** Seconds of content reveal for card i (its local time runs 0..this). */
  faceDuration(i: number): number {
    return this.faces[i].duration;
  }

  /** Drawing-buffer size in pixels. Rebuilds layout, camera and timeline for the aspect. */
  setSize(w: number, h: number): void {
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    const layout = computeLayout(w / h, this.spec.format ?? '9:16');
    this.camera.aspect = w / h;
    this.camera.position.set(0, 0, layout.camZ);
    this.camera.updateProjectionMatrix();
    this.retime();
    this.overlay.resize(w, h);
  }

  private retime(): void {
    const spec = resolveTimelineSpec(this.spec);
    spec.cards.forEach((c, i) => (c.duration = this.faces[i].duration));
    this.timeline = buildTimeline(spec, computeLayout(this.width / this.height, this.spec.format ?? '9:16'));
  }

  private faceContext(i: number, ctx: CanvasRenderingContext2D): FaceContext {
    const { w, h } = faceSize(this.spec.format);
    return { ctx, w, h, theme: this.spec.cards[i].theme, type: this.type, brand: this.spec.header.brand, index: i, total: this.spec.cards.length };
  }

  /**
   * Redraw card i's face for local time `lt` if it changed; returns the canvas. The content stops at
   * its duration, while animated pictures go on looping.
   */
  drawFace(i: number, lt: number): HTMLCanvasElement {
    if (!this.ready) throw new Error('DeckScene.prepare() must finish before drawing');
    const f = this.faces[i];
    const clock = Math.max(lt, 0);
    const at = Math.min(clock, f.duration);
    const key = f.animations.length ? `${at}|${f.animations.map((a) => a.indexAt(clock))}` : `${at}`;
    if (key !== f.lastKey) {
      const { ctx } = f;
      ctx.reset();
      f.type.draw({ ...this.faceContext(i, ctx), clock }, f.data, f.prepared, at);
      f.tex.needsUpdate = true;
      f.lastKey = key;
    }
    return f.canvas;
  }

  render(renderer: THREE.WebGLRenderer, t: number): void {
    const poses = this.timeline.poses(t);
    poses.forEach((p, i) => {
      const card = this.cards[i];
      const g = card.group;
      g.position.set(p.x, p.y, p.z);
      g.rotation.set(p.rx, p.ry, p.rz);
      g.scale.setScalar(p.s);

      const lt = t - this.timeline.revealAt[i];
      this.drawFace(i, lt);
      const sp = this.faces[i].type.sticker;
      if (card.sticker && sp) card.sticker.setPeel(clamp01((lt - sp.start) / sp.duration));
    });
    this.overlay.draw(this.timeline.shell(t));
    renderer.render(this.scene, this.camera);
    this.overlay.render(renderer);
  }
}
