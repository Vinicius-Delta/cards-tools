import * as THREE from 'three';
import { rendererFor, resolveData, resolveTimelineSpec, cardCaption } from '../cards';
import { animationsIn, frameOf, loadPicture, type Animation } from '../cards/picture';
import { framingOf } from '../cards/framing';
import { loadVideo, Video } from '../cards/video';
import { footerOn } from '../cards/kit';
import { assetOfUrl, fitOf, isVideoName } from '../project/media';
import { Cinema, type Box, type Veil } from './cinema';
import { shownClosing } from './closing';
import { mosaicPick, shownOpening } from './opening';
import { compareArt, MOSAIC_GROW, mosaicArt, OpeningLayer, pictureArt, type Art, type MosaicFace } from './openingArt';
import { createBurst, type Burst } from './burst';
import { shapeOf, type CardDive, type CardType, type FaceContext, type LeanFeel, type LiveState } from '../cards/types';
import { createCard, type Card } from './card';
import { attachFx, type FaceFx } from './screenfx';
import { Tilt } from './tilt';
import { clamp01 } from './ease';
import { drawBack, faceSize, makeFaceCanvas, toTexture } from './faces';
import { CARD_RADIUS, CARD_SHAPES, FOV, computeLayout, groundZ } from './layout';
import { fontStack, typeface, type Typeface } from './fonts';
import { drawNotes, NOTE_DRAWN, type Note, type PlacedNote } from './notes';
import { DARK_SHELL, LIGHT_SHELL, Overlay } from './overlay';
import { buildTimeline, REVEAL_LEAD, type Timeline } from './timeline';
import { CardWall, wallShape, type WallFace } from './wall';
import type { Pose } from './pose';
import type { ChromeSpot, DeckSpec, Format, ShellColors } from './types';
import { Backdrop, ON_DARK, ON_LIGHT } from './wallpaper';

/** Seconds of a card's reveal within which one drawing may come out the same as the one before. */
const NEAR = 0.25;
/** How dark the cards' shadows fall on the page. */
const GROUND_SHADE = 0.22;
const DEFAULT_BG = '#e7e4df';
/** Room left around a card drawn by itself, for a sticker curling off it (world units). */
export const CARD_ROOM = 0.12;
/** The room a lone card with notes has over it on top of that, in world units. */
export const NOTE_HEAD = 0.3;
/** A card stays long enough to show one loop of its animated picture, up to this many seconds. */
const LONGEST_LOOP = 8;

function samePixels(a: Uint32Array, b: Uint32Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

const luminance = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/** A dashed box around words that are hard to read, with what is wrong above it. */
function outline(ctx: CanvasRenderingContext2D, m: { x: number; y: number; w: number; h: number; label: string }): void {
  const pad = 22;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#f0ad5c';
  ctx.lineWidth = 6;
  ctx.setLineDash([22, 16]);
  ctx.strokeRect(m.x - pad, m.y - pad, m.w + 2 * pad, m.h + 2 * pad);
  ctx.setLineDash([]);
  ctx.font = '700 40px sans-serif';
  const w = ctx.measureText(m.label).width + 40;
  const [x, y] = [Math.max(0, m.x + m.w + pad - w), Math.max(0, m.y - pad - 58)];
  ctx.fillStyle = '#f0ad5c';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 58, 10);
  ctx.fill();
  ctx.fillStyle = '#1b1308';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(m.label, x + 20, y + 30);
  ctx.restore();
}

/** Draws a face whole in the middle of a canvas, `k` of its height or width at most, corners rounded. */
export function contain(ctx: CanvasRenderingContext2D, face: HTMLCanvasElement, radius: number, k: number, shadow?: string, body?: { x: number; y: number; w: number; h: number; r: number }): void {
  const { width, height } = ctx.canvas;
  const scale = Math.min(width / face.width, height / face.height) * k;
  const [w, h] = [face.width * scale, face.height * scale];
  const [x, y] = [(width - w) / 2, (height - h) / 2];
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.beginPath();
  // a see-through card casts its shadow from its solid part
  if (body && shadow) ctx.roundRect(x + body.x * scale, y + body.y * scale, body.w * scale, body.h * scale, body.r * scale);
  else ctx.roundRect(x, y, w, h, radius * scale);
  if (shadow) {
    ctx.shadowColor = shadow;
    ctx.shadowBlur = w * 0.07;
    ctx.shadowOffsetY = w * 0.035;
    ctx.fillStyle = '#111017';
    ctx.fill();
    ctx.shadowColor = 'transparent';
  }
  if (!body) ctx.clip();
  ctx.drawImage(face, x, y, w, h);
  ctx.restore();
}

/** Counts the fonts that finished loading: a face drawn before one is not drawn the same after it. */
let fontsSeen = 0;
document.fonts.addEventListener('loadingdone', () => fontsSeen++);

/** A card's front face: a canvas redrawn as a pure function of local time, uploaded when it changes. */
interface Face {
  /** Everything it is drawn from: a deck with the same takes the face over as it is. */
  made: string;
  type: CardType<Record<string, unknown>>;
  data: Record<string, unknown>;
  /** Its own shape, for a card that does not take the frame's. */
  shape: ReturnType<typeof shapeOf>;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** The face at the size a small picture uploads it at, if that is not its own. */
  small: CanvasRenderingContext2D | null;
  tex: THREE.CanvasTexture;
  prepared: unknown;
  duration: number;
  /** Animated pictures on the face; empty for most cards. */
  animations: Animation[];
  video: Video | null;
  /** The dive into its art; null for a card without one, and in a 4:5 post, which has none. */
  dive: CardDive | null;
  /** Shade and words over the video, drawn when first needed. */
  veil: Veil | null;
  lastKey: string;
  /** Counts the times the picture on the face came out different. */
  version: number;
  /** The face's pixels, kept only while its content is coming in, to tell a redraw that changed nothing. */
  pixels: Uint32Array | null;
  /** The point of its reveal it was last drawn at. */
  drawnAt: number;
  /** How long its effects have moved on beyond its clock, under a pointer on a still picture. */
  drift: number;
  /** Set on a card with a before and after: where its frame is, and where the viewer holds the divider. */
  compare: { area: { x: number; y: number; w: number; h: number } | null; split: number | null } | null;
  /** The pictures on the face as it was last drawn that can be looked at up close. */
  zooms: { x: number; y: number; w: number; h: number; src: string }[];
}

/** A video's turn on the screen, for whoever writes the file. */
export interface VideoSegment {
  /** Where in its file the part that plays starts. */
  from: number;
  asset: string;
  start: number;
  duration: number;
  fit: boolean;
}

/** Whether any card says something beside it or under it. */
const hasCaptions = (spec: DeckSpec): boolean =>
  spec.cards.some((c) => {
    // what the card says by its own fields counts, not only words set over them
    const caption = cardCaption(c);
    return !!(caption.kicker?.trim() || caption.line?.trim());
  });

/** How close to the start, the middle or the end a held divider is drawn in, as a part of the width. */
const MAGNET = 0.04;

/** A held divider: it rests on 0, 50% and 100% when near one, and eases back to the hand without a jump. */
export function magnet(split: number): number {
  for (const stop of [0, 0.5, 1]) {
    const off = split - stop;
    if (Math.abs(off) < MAGNET) return stop + Math.sign(off) * Math.max(0, Math.abs(off) - MAGNET / 2) * 2;
  }
  return split;
}

/**
 * The whole composition: cards in a 3D scene plus a screen-space overlay. Everything is a pure
 * function of `t`, so live preview and frame-by-frame export share this path.
 * Call `prepare()` once (loads images) before the first `render`.
 */
/** The sound under an opening with a video; the file repeats for as long as the picture does. */
export interface OpeningSound {
  asset: string;
  duration: number;
  fade: number;
}

export class DeckScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 100);
  private readonly cards: Card[];
  private readonly faces: Face[];
  /** The screen's effects, on the fronts of the cards that have one. */
  private readonly fx = new Map<Face, FaceFx>();
  /** Cards that lean in a way of their own, and those that burst as they arrive. */
  private readonly feels = new Map<Face, LeanFeel>();
  private readonly bursts = new Map<number, Burst>();
  /** What the cards that have notes ask to have said, and the layer for a card by itself. */
  private readonly notes = new Map<number, Note[]>();
  private loose: Overlay | null = null;
  private readonly overlay = new Overlay();
  private readonly cinema = new Cinema();
  private readonly ground: THREE.Mesh;
  /** Where the resting card is on screen, in drawing-buffer pixels. */
  private stage: { card: Box; radius: number } = { card: { x: 0, y: 0, w: 1, h: 1 }, radius: 0 };
  /** Set while a card is being drawn by itself. */
  private alone = false;
  /** Called when a video frame asked for has arrived and the picture should be drawn again. */
  onFrame?: () => void;
  private readonly type: Typeface;
  private timeline!: Timeline;
  private width = 0;
  private height = 0;
  private ready = false;
  /** What the shadow map and the page words were last drawn from: both are kept while nothing moves. */
  private lastShadow = '';
  private lastShell = '';
  /** The page's colors in the picture being drawn. */
  private shown: ShellColors | null = null;
  /** The page behind the scene while an end's own color is on it. */
  private tinted: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string } | null = null;
  /** The wallpaper, once its picture has loaded, and the blur it was last painted with. */
  private wall: Backdrop | null = null;
  /** The closing of a long deck: its cards drifting in columns. Made once a frame size is set. */
  private cardWall: CardWall | null = null;
  private wallTex: THREE.CanvasTexture | null = null;
  private lastWall = -1;
  /** What the opening has behind its words, if anything, and what shows when it has gone. */
  private cover: OpeningLayer | null = null;
  /** A "Before / after" opening held on one of its two, for a still picture of it. */
  private side: number | null = null;
  /** A card held on one of its two screens, for a still picture of it on the page. */
  private heldSide: { i: number; side: 'Before' | 'After' } | null = null;
  private under: THREE.Color | THREE.Texture;
  /** A still of the opening is wanted: its video, if it has one, is left alone. */
  private readonly still: boolean;
  /** Drawn off screen: its opening's video is not the one the player moves. */
  private readonly offscreen: boolean;

  /** Faces and the back shared with the deck this one is replacing: not this one's to free yet. */
  private lent = new Set<Face>();
  private backLent: THREE.CanvasTexture | null = null;
  private readonly back: { made: string; tex: THREE.CanvasTexture };

  /**
   * `previous` is the deck on screen. Cards that did not change keep their face, pictures and texture,
   * so an edit costs one card and not all of them.
   */
  private readonly spec: DeckSpec;

  constructor(
    given: DeckSpec,
    maxAniso: number,
    previous?: DeckScene,
    { still = false, offscreen = false, texels = 1 }: { still?: boolean; offscreen?: boolean; texels?: number } = {},
  ) {
    const spec = (this.spec = { ...given, intro: shownOpening(given), outro: shownClosing(given) });
    this.still = still;
    this.offscreen = offscreen;
    const bg = /^#[0-9a-f]{6}$/i.test(spec.background ?? '') ? spec.background! : DEFAULT_BG;
    this.scene.background = this.under = new THREE.Color(bg);
    this.overlay.colors = spec.shell ?? (luminance(bg) < 0.45 ? DARK_SHELL : LIGHT_SHELL);
    // a "Full picture" covers the page, so a color of the opening's own would not show
    this.overlay.ends = { intro: spec.intro.template === 'picture' && spec.intro.image ? undefined : spec.intro.color, outro: spec.outro.color };

    this.type = typeface(spec.fonts);
    this.overlay.type = this.type;

    const spare = new Map<string, Face>(previous?.ready ? previous.faces.map((f) => [f.made, f]) : []);
    this.faces = spec.cards.map((c, i) => {
      const made = JSON.stringify([fontsSeen, spec.format, spec.fonts, c.type, c.blocks, c.data, c.theme, spec.header.brand, spec.header.footer, c.number?.index ?? i, c.number?.total ?? spec.cards.length]);
      const same = spare.get(made);
      if (same) {
        // one deck cannot show one face twice
        spare.delete(made);
        this.lent.add(same);
        return same;
      }
      const type = rendererFor(c);
      const data = resolveData(c);
      const shape = shapeOf(type, data);
      const { canvas, ctx } = makeFaceCanvas(spec.format, shape);
      const tex = toTexture(canvas, true, maxAniso);
      // a deck drawn small uploads a copy of each face at that size, not the face itself
      let small: CanvasRenderingContext2D | null = null;
      if (texels < 1) {
        small = makeFaceCanvas(spec.format, { w: Math.round(canvas.width * texels), h: Math.round(canvas.height * texels) }).ctx;
        small.imageSmoothingQuality = 'high';
        tex.image = small.canvas;
      }
      return { made, type, data, shape, canvas, ctx, small, tex, prepared: null, duration: type.duration(data), animations: [], video: null, dive: spec.format === '4:5' ? null : (type.dive?.(data) ?? null), veil: null, lastKey: '', version: 0, pixels: null, drawnAt: 0, drift: 0, compare: c.blocks?.includes('compare') ? { area: null, split: null } : null, zooms: [] };
    });

    const backMade = JSON.stringify([spec.back, spec.format]);
    if (previous?.back.made === backMade) this.backLent = previous.back.tex;
    this.back = { made: backMade, tex: this.backLent ?? drawBack(spec.back, maxAniso, spec.format) };
    const back = this.back.tex;
    // cards with a shape of their own have the same pattern drawn for it
    const backs = new Map<string, THREE.Texture>();
    const backOf = (own: CardType<unknown>['shape']): THREE.Texture => {
      if (!own) return back;
      const key = `${own.w}x${own.h}r${own.radius}`;
      let tex = backs.get(key);
      if (!tex) backs.set(key, (tex = drawBack(spec.back, maxAniso, spec.format, own)));
      return tex;
    };
    this.cards = spec.cards.map((c, i) => {
      const face = this.faces[i];
      let sticker: Parameters<typeof createCard>[0]['sticker'];
      const sp = face.type.sticker;
      if (sp) {
        const size = this.faceSizeOf(i);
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
      const world = this.worldOf(i);
      // a see-through card's solid part, from the card's middle, in world units
      const solid = face.shape?.body;
      const k = solid ? world.w / face.shape!.w : 0;
      const body = solid && {
        x: (solid.x + solid.w / 2 - face.shape!.w / 2) * k,
        y: (face.shape!.h / 2 - solid.y - solid.h / 2) * k,
        w: solid.w * k,
        h: solid.h * k,
        radius: solid.r * k,
      };
      const card = createCard({
        width: world.w,
        height: world.h,
        radius: world.radius,
        depth: 0.07,
        front: face.tex,
        back: backOf(solid ? { w: solid.w, h: solid.h, radius: solid.r } : face.shape),
        body,
        sticker,
      });
      this.scene.add(card.group);
      const fx = face.type.screenFx?.(face.data);
      if (fx) this.fx.set(face, attachFx(card.face, fx));
      const feel = face.type.leans?.(face.data);
      if (feel) this.feels.set(face, feel);
      const notes = face.type.notes?.(face.data);
      if (notes?.length) this.notes.set(i, notes);
      const color = face.type.burst?.(face.data);
      if (color) {
        const burst = createBurst(color, body ? body.w : world.w, body ? body.x : 0, body ? body.y : 0, luminance(bg) >= 0.45);
        this.scene.add(burst.group);
        this.bursts.set(i, burst);
      }
      return card;
    });

    const ground = (this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 80),
      new THREE.ShadowMaterial({ color: 0x3a312a, opacity: GROUND_SHADE }),
    ));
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
    const shape = CARD_SHAPES[spec.format ?? '9:16'];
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
    const { wallpaper } = this.spec;
    // a picture that cannot be read leaves the background color
    const picture = wallpaper ? await loadPicture(wallpaper.image).catch(() => null) : null;
    if (wallpaper && picture) {
      this.wall = new Backdrop(frameOf(picture), framingOf(wallpaper.frame), wallpaper.blur);
      this.dressWall();
    }
    await Promise.all(
      this.faces.map(async (f, i) => {
        if (this.lent.has(f)) return;
        const theme = this.spec.cards[i].theme;
        f.prepared = f.type.prepare ? await f.type.prepare(f.data, theme) : null;
        f.animations = animationsIn(f.prepared);
        f.video = f.prepared instanceof Video ? f.prepared : null;
        if (f.video) f.video.onFrame = () => this.onFrame?.();
        f.duration = Math.max(f.duration, ...f.animations.map((a) => Math.min(a.length, LONGEST_LOOP)));
      }),
    );
    await this.dressOpening();
    this.ready = true;
    // a loop may have lengthened its card
    this.retime();
  }

  /** Loads what the opening has behind its words; what cannot be read leaves the background. */
  private async dressOpening(): Promise<void> {
    const art = await this.openingArt().catch(() => null);
    if (!art) return;
    this.cover = new OpeningLayer(art);
    this.cover.resize(this.width, this.height);
    this.lastShell = '';
  }

  private async openingArt(): Promise<Art | null> {
    const { intro } = this.spec;
    if (intro.hidden) return null;
    if (intro.template === 'picture' && intro.image) {
      const video = isVideoName(intro.image);
      const source = await (video ? loadVideo(intro.image, 0, 0, this.offscreen ? 'opening, off screen' : 'opening') : loadPicture(intro.image));
      if (source instanceof Video && !this.still) source.onFrame = () => this.onFrame?.();
      this.overlay.over = ON_DARK;
      return pictureArt(source, this.still);
    }
    if (intro.template === 'compare') {
      const [before, after] = await Promise.all([loadPicture(intro.before!), loadPicture(intro.after!)]);
      return compareArt({ picture: before, frame: intro.beforeFrame }, { picture: after, frame: intro.afterFrame }, () => this.shown ?? this.overlay.colors, fontStack(this.spec.fonts?.body ?? 'Figtree'), () => this.side);
    }
    if (intro.template === 'mosaic') {
      // upright in a wide video too: four landscape faces in a row come out small
      const upright = this.spec.format === '4:5' ? '4:5' : '9:16';
      const { w, h } = faceSize(upright);
      const faces = mosaicPick(this.spec.cards).map((i): MosaicFace => {
        const f = this.faces[i];
        const { canvas, ctx } = makeFaceCanvas(upright);
        if (!f.shape) {
          f.type.draw({ ...this.faceContext(i, ctx), w, h, clock: this.stillClock(f) }, f.data, f.prepared, f.duration);
          return { image: canvas };
        }
        // a card of its own shape stands whole in the box, the rest of it see-through
        const own = makeFaceCanvas(this.spec.format, f.shape);
        f.type.draw({ ...this.faceContext(i, own.ctx), clock: this.stillClock(f) }, f.data, f.prepared, f.duration);
        contain(ctx, own.canvas, f.shape.radius, 1);
        // where contain put it, so that the solid part is found there
        const k = Math.min(canvas.width / own.canvas.width, canvas.height / own.canvas.height);
        const [x, y] = [(canvas.width - own.canvas.width * k) / 2, (canvas.height - own.canvas.height * k) / 2];
        const body = f.shape.body;
        const solid = body ?? { x: 0, y: 0, w: own.canvas.width, h: own.canvas.height, r: f.shape.radius };
        return { image: canvas, cut: { x: x + solid.x * k, y: y + solid.y * k, w: solid.w * k, h: solid.h * k, r: solid.r * k, grow: body ? MOSAIC_GROW : 1 } };
      });
      return mosaicArt(faces, CARD_RADIUS / CARD_SHAPES[upright].w);
    }
    return null;
  }

  get duration(): number {
    return this.timeline.duration;
  }

  /** This deck is the one on screen now: what it shared with `previous` is its own to keep. */
  takeOver(previous: DeckScene | null): void {
    if (previous) {
      previous.lent = this.lent;
      previous.backLent = this.backLent;
    }
    this.lent = new Set();
    this.backLent = null;
    for (const f of this.faces) {
      if (f.compare) f.compare.split = null;
      if (f.video) f.video.onFrame = () => this.onFrame?.();
    }
    const video = this.cover?.video;
    if (video) video.onFrame = () => this.onFrame?.();
  }

  /** When each part of the video is complete, for still pictures. */
  get rest(): Timeline['rest'] {
    return this.timeline.rest;
  }

  /** The video cut into its parts, with each one's length. */
  get parts(): Timeline['parts'] {
    return this.timeline.parts;
  }

  /** Seconds the way back to the start takes, when the video loops. */
  get loopSeconds(): number {
    const { loop } = this.timeline;
    return loop ? loop.end - loop.start : 0;
  }

  /** Global times for card i: landing, end of its reveal, and end of its hold. */
  cardTimes(i: number): { landing: number; revealed: number; holdEnd: number } {
    const tl = this.timeline;
    return { landing: tl.landing[i], revealed: tl.revealAt[i] + this.faces[i].duration, holdEnd: tl.holdEnd[i] };
  }

  /** The caption of the card on screen at `t`, if one shows. */
  captionsAt(t: number): { kicker: string; line: string } | null {
    const c = this.timeline.shell(t).captions.at(-1);
    return c ? { kicker: c.kicker, line: c.line } : null;
  }

  /** Frees GPU resources; the scene cannot be used afterwards. */
  dispose(): void {
    // what another deck shows stays
    const keep = new Set<THREE.Texture>([...this.lent].map((f) => f.tex));
    if (this.backLent) keep.add(this.backLent);
    const free = (t: THREE.Texture): void => {
      if (!keep.has(t)) t.dispose();
    };
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) free(v);
        if (m instanceof THREE.ShaderMaterial) {
          for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture) free(u.value);
        }
        m.dispose();
      }
    });
    this.scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight) o.shadow.dispose();
    });
    for (const f of this.faces) {
      if (this.lent.has(f)) continue;
      f.tex.dispose();
      // a still was never playing it, and the player may be
      if (!this.still) f.video?.stop();
    }
    for (const fx of this.fx.values()) fx.dispose();
    this.wallTex?.dispose();
    this.cardWall?.dispose();
    this.cover?.dispose();
    this.tinted?.tex.dispose();
    this.overlay.dispose();
    this.loose?.dispose();
    this.cinema.dispose();
  }

  /** Puts the wallpaper behind the scene at the size of the picture being drawn. */
  private dressWall(): void {
    const wall = this.wall!;
    wall.resize(this.width, this.height);
    this.wallTex?.dispose();
    const tex = (this.wallTex = new THREE.CanvasTexture(wall.canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    this.scene.background = this.under = tex;
    this.overlay.colors = wall.light ? ON_LIGHT : ON_DARK;
    this.lastShell = '';
    this.lastWall = -1;
  }

  /**
   * The page with an end's own color over it, as far as it is in; null while neither is. Its `key`
   * changes with what it shows.
   */
  private page(tint: { intro: number; outro: number }): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string } | null {
    const { intro, outro } = this.overlay.ends;
    const layers = [
      { own: intro, k: tint.intro },
      { own: outro, k: tint.outro },
    ].flatMap(({ own, k }) => (own && k > 0.001 ? [{ own, k }] : []));
    if (!layers.length) return null;
    const wall = this.wall?.canvas;
    const [w, h] = wall ? [wall.width, wall.height] : [2, 512];
    const key = JSON.stringify([wall ? this.lastWall : (this.under as THREE.Color).getHexString(), w, h, layers.map(({ own, k }) => [own.top, own.bottom, k.toFixed(3)])]);
    if (this.tinted?.key === key) return this.tinted;
    let page = this.tinted;
    if (!page || page.canvas.width !== w || page.canvas.height !== h) {
      page?.tex.dispose();
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      page = this.tinted = { canvas, tex, key: '' };
    }
    const ctx = page.canvas.getContext('2d')!;
    ctx.globalAlpha = 1;
    if (wall) ctx.drawImage(wall, 0, 0);
    else {
      ctx.fillStyle = `#${(this.under as THREE.Color).getHexString()}`;
      ctx.fillRect(0, 0, w, h);
    }
    for (const { own, k } of layers) {
      const fill = ctx.createLinearGradient(0, 0, 0, h);
      fill.addColorStop(0, own.top);
      fill.addColorStop(1, own.bottom);
      ctx.globalAlpha = k;
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, w, h);
    }
    page.key = key;
    page.tex.needsUpdate = true;
    return page;
  }

  private blurAt(t: number): number {
    return this.wall?.blur ? Math.round(this.timeline.backdrop(t) * 100) / 100 : 0;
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
    const layout = computeLayout(w / h, this.spec.format ?? '9:16', hasCaptions(this.spec));
    this.camera.aspect = w / h;
    this.camera.position.set(0, 0, layout.camZ);
    this.camera.updateProjectionMatrix();
    this.retime();
    this.overlay.resize(w, h);
    this.lastShell = '';
    this.cinema.resize(w, h);
    if (this.wall) this.dressWall();
    this.cover?.resize(w, h);
    const px = h / layout.visH;
    this.stage = {
      card: {
        x: (layout.stageX - layout.cardW / 2 + layout.visW / 2) * px,
        y: (layout.visH / 2 - layout.stageY - layout.cardH / 2) * px,
        w: layout.cardW * px,
        h: layout.cardH * px,
      },
      radius: CARD_RADIUS * px,
    };
  }

  /** How far up and down the cards in the frame reach at `t`, as fractions of its height. */
  private reach(t: number): { top: number; bottom: number } {
    this.camera.updateMatrixWorld();
    const place = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    let top = 1;
    let bottom = 0;
    for (const [i, p] of this.timeline.poses(t).entries()) {
      const { w, h } = this.worldOf(i);
      place.compose(new THREE.Vector3(p.x, p.y, p.z), turn.setFromEuler(new THREE.Euler(p.rx, p.ry, p.rz)), new THREE.Vector3(p.s, p.s, p.s));
      const corners = [0, 1, 2, 3].map((c) => new THREE.Vector3(((c % 2) - 0.5) * w, (0.5 - (c >> 1)) * h, 0).applyMatrix4(place).project(this.camera));
      if (corners.every((c) => c.x < -1) || corners.every((c) => c.x > 1)) continue;
      for (const c of corners) {
        top = Math.min(top, (1 - c.y) / 2);
        bottom = Math.max(bottom, (1 - c.y) / 2);
      }
    }
    return { top, bottom };
  }

  private retime(): void {
    const spec = resolveTimelineSpec(this.spec);
    spec.cards.forEach((c, i) => {
      c.duration = this.faces[i].duration;
      c.video = this.faces[i].video?.duration;
      const dive = this.faces[i].dive;
      c.dive = dive ? dive.seconds + dive.linger : undefined;
    });
    this.timeline = buildTimeline(spec, computeLayout(this.width / this.height, this.spec.format ?? '9:16', hasCaptions(this.spec)));
    const { opening, closing } = this.timeline.rest;
    const stack = opening === null ? null : this.reach(opening);
    const grid = closing === null ? null : this.reach(closing);
    this.overlay.room = { stackTop: stack?.top ?? 1, gridTop: grid?.top ?? 1, gridBottom: grid?.bottom ?? 0 };
    this.cardWall?.dispose();
    this.cardWall = null;
    const { wall } = this.timeline;
    if (wall) {
      const aspect = this.width / this.height;
      const card = computeLayout(aspect, this.spec.format ?? '9:16', hasCaptions(this.spec));
      this.cardWall = new CardWall(this.faces.length, card.cardW / card.cardH, wall.seconds);
      this.cardWall.resize(this.width, this.height);
      // the words stand clear of the wall, as they do of the grid
      const { top, bottom } = wallShape(aspect);
      this.overlay.room = { ...this.overlay.room, gridTop: top, gridBottom: bottom + 0.02 };
    }
    this.lastShell = '';
  }

  private faceContext(i: number, ctx: CanvasRenderingContext2D): FaceContext {
    const { w, h } = this.faceSizeOf(i);
    const { theme, number } = this.spec.cards[i];
    return { ctx, w, h, theme, type: this.type, brand: this.spec.header.brand, named: this.named, footer: this.spec.header.footer, index: number?.index ?? i, total: number?.total ?? this.spec.cards.length };
  }

  /**
   * Redraw card i's face for local time `lt` if it changed; returns the canvas. The content stops at
   * its duration, while animated pictures go on looping.
   */
  /** True while cards are drawn to go out by themselves ("Card only"), which says the name on them. */
  named = false;
  /** True while the deck is on the editor's screen: cards with a `screenFx` lean and show it there. */
  live = false;
  private readonly tilt = new Tilt();
  /** Places on a card the editor points out, by card: outlined on the screen only. */
  marks: ReadonlyMap<number, { x: number; y: number; w: number; h: number; label: string }> = new Map();

  /** Card i's effect as the screen has it at its time `clock`, if the card has one and is on screen. */
  private liveOf(i: number): LiveState | undefined {
    const f = this.faces[i];
    if (!this.live || !this.fx.has(f)) return undefined;
    const held = this.tilt.of(i);
    return { drift: f.drift, x: held?.x ?? 0.5, y: held?.y ?? 0.5, lift: held?.lift ?? 0 };
  }

  /** Brings the screen's effect on card i to local time `lt`, or takes it off for a video or picture. */
  private lay(i: number, lt: number): void {
    const fx = this.fx.get(this.faces[i]);
    if (!fx) return;
    const live = this.liveOf(i);
    if (live) fx.show(Math.max(lt, 0), live);
    else fx.hide();
  }

  /**
   * The pointer at (x, y) of the picture, as fractions of it, or gone: the card under it that leans
   * takes it. Returns whether it is over one.
   */
  pointAt(at: { x: number; y: number } | null): boolean {
    let near: { card: number; x: number; y: number; far: number; feel?: LeanFeel } | null = null;
    for (let i = 0; at && i < this.cards.length; i++) {
      if (!this.fx.has(this.faces[i]) && !this.feels.has(this.faces[i])) continue;
      const hit = this.pointOnFace(i, at.x, at.y);
      if (!hit) continue;
      const { w, h } = this.faceSizeOf(i);
      const x = hit.fx / w;
      const y = hit.fy / h;
      // a card that has the pointer holds on a little past its edge, as leaning moves the edge
      const edge = this.tilt.of(i) ? 0.05 : 0;
      if (x >= -edge && x <= 1 + edge && y >= -edge && y <= 1 + edge && (!near || hit.far < near.far)) near = { card: i, x: clamp01(x), y: clamp01(y), far: hit.far, feel: this.feels.get(this.faces[i]) };
    }
    this.tilt.point(near);
    return near !== null;
  }

  /** Moves the lean on by `dt` seconds; true if the picture changes. `playing`: the clock runs by itself. */
  stepTilt(dt: number, playing: boolean): boolean {
    const moved = this.tilt.step(dt);
    if (moved && !playing) this.faces.forEach((f, i) => void (this.tilt.of(i) && (f.drift += dt)));
    return moved;
  }

  drawFace(i: number, lt: number, clock = Math.max(lt, 0)): HTMLCanvasElement {
    if (!this.ready) throw new Error('DeckScene.prepare() must finish before drawing');
    const f = this.faces[i];
    const at = Math.min(Math.max(lt, 0), f.duration);
    const loop = f.type.loop?.(f.data) ?? null;
    // under the screen's effect the card is drawn without it, and the loop asks for no redraw
    const screen = this.live && this.fx.has(f);
    // a card whose layers part with the pointer is drawn for how it leans
    const held = this.live && this.feels.get(f)?.face ? this.tilt.of(i) : null;
    const lean = held ? { rx: Math.round(held.rx * 500) / 500, ry: Math.round(held.ry * 500) / 500, lift: Math.round(held.lift * 50) / 50 } : undefined;
    const solo = this.heldSide?.i === i ? this.heldSide.side : null;
    // a card by itself dives inside its own outline; in the video the dive is drawn over the frame
    const dive = this.alone && f.dive && lt > REVEAL_LEAD && lt < REVEAL_LEAD + f.dive.seconds ? lt - REVEAL_LEAD : undefined;
    let key = this.faceKey(f, at, clock, screen ? null : loop) + (screen ? '|screen' : '') + (lean ? `|${lean.rx},${lean.ry},${lean.lift}` : '') + (solo ? `|${solo}` : '') + (dive === undefined ? '' : `|dive ${dive.toFixed(3)}`) + (this.named ? '|named' : '');
    const mark = this.live ? this.marks.get(i) : undefined;
    if (mark) key += `|${mark.label}|${mark.x},${mark.y}`;
    if (key !== f.lastKey) {
      const { ctx } = f;
      ctx.reset();
      const c = f.compare;
      const compare = c ? { split: c.split ?? undefined, onPicture: (area: { x: number; y: number; w: number; h: number }) => (c.area = area) } : null;
      f.zooms = [];
      const onZoom = (b: { x: number; y: number; w: number; h: number }, src: unknown): void => {
        if (typeof src === 'string' && src && !isVideoName(src)) f.zooms.push({ x: b.x, y: b.y, w: b.w, h: b.h, src });
      };
      f.type.draw({ ...this.faceContext(i, ctx), ...compare, clock, screen, lean, dive, onZoom }, solo ? { ...f.data, compareShow: solo } : f.data, f.prepared, at);
      if (mark) outline(ctx, mark);
      const first = f.lastKey === '';
      f.lastKey = key;
      // Much of a card's time is for reading: the content is all there and redraws come out the
      // same. Those are told apart, so the texture and the frame are not sent again.
      const arriving = !f.animations.length && !loop && !lean && at < f.duration;
      // (a first drawing has nothing to be compared with, and reading it back is slow)
      // (nor is there anything to tell apart after a jump to another moment: nothing to read back)
      const near = Math.abs(at - f.drawnAt) < NEAR;
      f.drawnAt = at;
      const pixels = !first && (f.pixels || (arriving && near)) ? new Uint32Array(ctx.getImageData(0, 0, f.canvas.width, f.canvas.height).data.buffer) : null;
      if (!pixels || !f.pixels || !samePixels(pixels, f.pixels)) {
        f.version++;
        if (f.small) {
          const { width, height } = f.small.canvas;
          f.small.clearRect(0, 0, width, height);
          f.small.drawImage(f.canvas, 0, 0, width, height);
        }
        f.tex.needsUpdate = true;
      }
      f.pixels = arriving ? pixels : null;
    }
    return f.canvas;
  }

  // ---- cards with a shape or a motion of their own ----------------------------------------------
  /** Card i's face in pixels. */
  faceSizeOf(i: number): { w: number; h: number } {
    return this.faces[i].shape ?? faceSize(this.spec.format);
  }

  /** Card i in the scene: a card of its own shape stands as tall as the others, or as wide. */
  private worldOf(i: number): { w: number; h: number; radius: number } {
    const box = CARD_SHAPES[this.spec.format ?? '9:16'];
    const own = this.faces[i].shape;
    if (!own) return { w: box.w, h: box.h, radius: CARD_RADIUS };
    const h = Math.min(box.h, (box.w * own.h) / own.w);
    const w = (h * own.w) / own.h;
    return { w, h, radius: (own.radius / own.w) * w };
  }

  /** Card i's corner radius in the pixels of its face. */
  faceRadius(i: number): number {
    return (this.worldOf(i).radius / this.worldOf(i).w) * this.faceSizeOf(i).w;
  }

  /** Whether card i is not the shape of the video's frame cards. */
  ownShape(i: number): boolean {
    return !!this.faces[i].shape;
  }

  /**
   * A post picture of a card with a shape of its own: the card whole on the page, where the other
   * cards fill the picture.
   */
  drawPost(i: number, width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const wall = this.wall?.canvas;
    ctx.fillStyle = this.spec.background && /^#[0-9a-f]{6}$/i.test(this.spec.background) ? this.spec.background : DEFAULT_BG;
    ctx.fillRect(0, 0, width, height);
    if (wall) ctx.drawImage(wall, 0, 0, width, height);
    const notes = this.notes.get(i) ?? [];
    const face = this.drawStill(i);
    // notes go over the card, which gives way to them
    const k = notes.length ? 0.84 : 0.9;
    const scale = Math.min(width / face.width, height / face.height) * k;
    const drop = notes.length ? Math.round(height * 0.025) : 0;
    ctx.save();
    ctx.translate(0, drop);
    contain(ctx, face, this.faces[i].shape!.radius, k, 'rgba(30,22,14,0.34)', this.faces[i].shape!.body);
    ctx.restore();
    const placed = notes.map((n) => {
      const at = { x: (width - face.width * scale) / 2 + n.x * scale, y: (height - face.height * scale) / 2 + drop + n.y * scale, r: n.r * scale };
      return { text: n.text, side: n.side, ...at, home: at, t: NOTE_DRAWN, alpha: 1 };
    });
    drawNotes(ctx, placed, width, height, { ink: this.overlay.colors.strong, font: (px) => this.type.body(600, px) }, true);
    return canvas;
  }

  /** Where the cards are at `t`, with the motion of those that move by themselves. */
  private posesAt(t: number): Pose[] {
    return this.timeline.poses(t).map((p, i) => {
      const m = this.faces[i].type.motion?.(this.faces[i].data, this.localTime(i, t));
      if (!m) return p;
      // face down whatever way it comes in, then turned over once
      const ry = p.ry + (Math.PI - p.ry) * m.turn + m.ry;
      return { ...p, y: p.y + m.dy * p.s, rx: p.rx + m.rx, ry, s: p.s * m.s };
    });
  }

  // ---- the two pictures of a before and after -----------------------------------------------------
  get format(): Format {
    return this.spec.format ?? '9:16';
  }

  /** Whether card i has a before and after on it. */
  hasCompare(i: number): boolean {
    return !!this.faces[i].compare;
  }

  /** Holds card i on one of its two screens for what is drawn next; null lets its divider go. */
  holdCard(i: number, side: 'Before' | 'After' | null): void {
    this.heldSide = side ? { i, side } : null;
  }

  /** Card i's face complete, showing one of its two screens whole, on a canvas of its own. */
  drawSide(i: number, side: 'Before' | 'After'): HTMLCanvasElement {
    const f = this.faces[i];
    const { canvas, ctx } = makeFaceCanvas(this.spec.format, f.shape);
    f.type.draw({ ...this.faceContext(i, ctx), clock: f.duration }, { ...f.data, compareShow: side }, f.prepared, f.duration);
    return canvas;
  }

  /** Whether the opening is a before and after. */
  get openingCompares(): boolean {
    return !this.spec.intro.hidden && this.spec.intro.template === 'compare';
  }

  /** Holds that opening on Before (0) or After (1) for what is drawn next; null lets it sweep. */
  holdOpening(side: 0 | 1 | null): void {
    this.side = side;
  }

  /** Card i's face with all its content in, as a picture of the card shows it. */
  drawStill(i: number): HTMLCanvasElement {
    const f = this.faces[i];
    // a picture of the card is as a video has it, not as the screen does
    const { live } = this;
    this.live = false;
    try {
      return this.drawFace(i, f.duration, this.stillClock(f));
    } finally {
      this.live = live;
    }
  }

  private stillClock(f: Face): number {
    return f.type.loop?.(f.data)?.still ?? f.duration;
  }

  /**
   * What a face shows: the point its content reveal is at, its animations' frames at `clock` and
   * where its loop is, which is one and the same all through the loop's rest.
   */
  private faceKey(f: Face, at: number, clock: number, loop: ReturnType<NonNullable<Face['type']['loop']>>): string {
    let key = f.animations.length ? `${at}|${f.animations.map((a) => a.indexAt(clock))}` : `${at}`;
    if (loop) {
      const tau = clock % loop.seconds;
      if (tau > loop.from && tau < loop.to) key += `|${tau.toFixed(3)}`;
    }
    return f.compare?.split == null ? key : `${key}|${f.compare.split}`;
  }

  /**
   * Card i's time for drawing it in the deck. A looping face finishes the turn it is in when the
   * card leaves the middle and then holds still, so that only the card in view is drawn anew.
   */
  private liveTime(i: number, t: number): number {
    const lt = this.localTime(i, t);
    const f = this.faces[i];
    const loop = f.type.loop?.(f.data);
    if (!loop) return lt;
    const leaves = this.timeline.holdEnd[i] - this.timeline.revealAt[i];
    return Math.min(lt, (Math.floor(leaves / loop.seconds) + 1) * loop.seconds);
  }

  /** Card i's own time at `t`: seconds since its content started, counted afresh once a loop brought it back. */
  private localTime(i: number, t: number): number {
    const { loop, duration, revealAt } = this.timeline;
    return loop && t >= loop.reset[i] ? t - duration - revealAt[i] : t - revealAt[i];
  }

  private peelAt(i: number, t: number): number | null {
    const sp = this.faces[i].type.sticker;
    return sp ? clamp01((this.localTime(i, t) - sp.start) / sp.duration) : null;
  }

  /**
   * Everything the picture at `t` is made of: two times with the same string give the same pixels,
   * so the second one need not be drawn. While a video has the screen, every time differs.
   * Brings the card faces up to `t` on the way.
   */
  signature(t: number): string {
    const screening = this.timeline.videos.some((s) => s && t > s.grow && t < s.back) || this.plungeAt(t) !== null;
    return JSON.stringify([
      this.width,
      this.height,
      this.posesAt(t),
      this.faces.map((f, i) => {
        this.drawFace(i, this.liveTime(i, t));
        const live = this.liveOf(i);
        const held = this.live && this.feels.has(f) ? this.tilt.of(i) : null;
        return [f.version, this.peelAt(i, t), live && [this.liveTime(i, t), live], held && [held.rx, held.ry, held.scale]];
      }),
      this.timeline.shell(t),
      [...this.notes].map(([i, notes]) => [notes.map((n) => Math.min(NOTE_DRAWN, Math.max(0, this.localTime(i, t) - n.at))), this.timeline.captionAlpha(i, t)]),
      this.blurAt(t),
      this.timeline.wall?.at(t),
      this.cover && this.timeline.shell(t).cover > 0 ? this.cover.frameKey(this.timeline.shell(t).coverAt) : null,
      screening ? t : null,
    ]);
  }

  private fitsVideo(i: number): boolean {
    const v = this.faces[i].video!;
    return fitOf(this.faces[i].data.videoFit, v.poster.width, v.poster.height, this.spec.format ?? '9:16') === 'fit';
  }

  /** The videos in the order they play, for the file export. */
  videoSegments(): VideoSegment[] {
    return this.timeline.videos.flatMap((slot, i) =>
      slot ? [{ asset: assetOfUrl(String(this.faces[i].data.image)), from: this.faces[i].video!.from, start: slot.start, duration: slot.end - slot.start, fit: this.fitsVideo(i) }] : [],
    );
  }

  /** The sound of an opening's video in a written file: from the start, fading out as the picture does. */
  openingSound(): OpeningSound | null {
    const image = this.spec.intro.image;
    const { coverEnd, coverFade } = this.timeline;
    return this.cover?.video && image && coverEnd > 0 ? { asset: assetOfUrl(image), duration: coverEnd, fade: coverFade } : null;
  }

  /** For writing a file: brings the opening's video to the moment `t` before that picture is drawn. */
  async seekOpening(t: number): Promise<void> {
    if (!this.cover) return;
    const { cover, coverAt } = this.timeline.shell(t);
    if (cover > 0) await this.cover.seek(coverAt);
  }

  /** The web page has no timeline to keep the opening's video to: it just runs while in sight. */
  runOpening(on: boolean): void {
    this.cover?.run(on);
  }

  /** Keeps the video elements in step with time `t`: the one on screen shows that moment, the rest wait. */
  syncVideo(t: number, playing: boolean): void {
    if (this.cover) {
      const { cover, coverAt } = this.timeline.shell(t);
      if (cover > 0) this.cover.sync(coverAt, playing);
      else this.cover.video?.stop();
    }
    const active = this.timeline.videos.findIndex((s) => s && t >= s.start && t < s.end);
    const on = active < 0 ? null : this.faces[active].video;
    on?.sync(t - this.timeline.videos[active]!.start, playing);
    for (const f of this.faces) if (f.video && f.video !== on) f.video.stop();
  }

  private veilOf(i: number): Veil | null {
    const f = this.faces[i];
    const veil = f.type.veil;
    if (!veil) return null;
    if (!f.veil) {
      const { w, h } = faceSize(this.spec.format);
      const words = document.createElement('canvas');
      words.width = w;
      words.height = h;
      veil.words(this.faceContext(i, words.getContext('2d')!), f.data);
      f.veil = { words, shade: (ctx, box) => veil.shade(ctx, box, f.data) };
    }
    return f.veil;
  }

  /** When card i dives, on the video's own clock; null for a card without a dive. */
  diveSlot(i: number): { start: number; end: number } | null {
    const dive = this.faces[i]?.dive;
    if (!dive) return null;
    const start = this.timeline.revealAt[i] + REVEAL_LEAD;
    return { start, end: start + dive.seconds };
  }

  /** The card whose dive has left the frame's own picture at `t`, and how far into it. */
  private plungeAt(t: number): { i: number; dive: CardDive; at: number; push: number } | null {
    for (const [i, f] of this.faces.entries()) {
      if (!f.dive) continue;
      const at = this.localTime(i, t) - REVEAL_LEAD;
      if (at <= 0 || at >= f.dive.seconds) continue;
      const push = f.dive.push(at);
      if (push > 0.001) return { i, dive: f.dive, at, push };
    }
    return null;
  }

  private plunge(renderer: THREE.WebGLRenderer, t: number): void {
    const now = this.plungeAt(t);
    const card = now && this.cards[now.i];
    if (!now || !card || !card.group.visible) return;
    const f = this.faces[now.i];
    const world = this.worldOf(now.i);
    // where the card stands in the picture just rendered
    card.group.updateMatrixWorld(true);
    this.camera.updateMatrixWorld();
    const corners = [0, 1, 2, 3].map((c) => new THREE.Vector3(((c % 2) - 0.5) * world.w, (0.5 - (c >> 1)) * world.h, 0).applyMatrix4(card.face.matrixWorld).project(this.camera));
    const xs = corners.map((c) => ((c.x + 1) / 2) * this.width);
    const ys = corners.map((c) => ((1 - c.y) / 2) * this.height);
    const rect = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    const page = this.page(this.timeline.shell(t).tint);
    this.cinema.plunge(renderer, {
      push: now.push,
      card: rect,
      radius: (world.radius / world.w) * rect.w,
      behind: page?.canvas ?? this.wall?.canvas ?? `#${(this.under as THREE.Color).getHexString()}`,
      paint: (ctx, box, radius) => now.dive.paint(this.faceContext(now.i, ctx), box, radius, f.prepared, now.at),
    });
  }

  /** The video that has the screen at `t`, drawn over everything else. */
  private screen(renderer: THREE.WebGLRenderer, t: number): void {
    const i = this.timeline.videos.findIndex((s) => s && t > s.grow && t < s.back);
    const v = i < 0 ? null : this.faces[i].video;
    if (!v) return;
    const slot = this.timeline.videos[i]!;
    const grow = t < slot.start ? (t - slot.grow) / (slot.start - slot.grow) : t < slot.end ? 1 : (slot.back - t) / (slot.back - slot.end);
    const picture = t < slot.start ? v.poster : t < slot.end ? v.element : v.last;
    // going back, the cover comes in over the last frame so that the card is as it was
    const over = t >= slot.end ? { picture: v.poster, alpha: clamp01((1 - grow) * 1.4) } : undefined;
    this.cinema.draw(renderer, {
      grow: clamp01(grow),
      ...this.stage,
      picture,
      width: v.element.videoWidth,
      height: v.element.videoHeight,
      over,
      fit: this.fitsVideo(i),
      veil: this.veilOf(i),
    });
  }

  /** The shape of the picture `renderCard` draws (world units): the card and a little room around it. */
  cardFrame(i: number): { w: number; h: number; room: number; head: number } {
    const shape = CARD_SHAPES[this.spec.format ?? '9:16'];
    const head = this.notes.has(i) ? NOTE_HEAD : 0;
    return { w: shape.w + 2 * CARD_ROOM, h: shape.h + 2 * CARD_ROOM + head, room: CARD_ROOM, head };
  }

  private drawAlone(i: number, lt: number): void {
    this.alone = true;
    try {
      this.drawFace(i, lt);
    } finally {
      this.alone = false;
    }
  }

  /** What `renderCard` would draw: equal strings mean equal pictures. */
  cardSignature(i: number, lt: number): string {
    this.drawAlone(i, lt);
    const sp = this.faces[i].type.sticker;
    const motion = this.faces[i].type.motion?.(this.faces[i].data, lt);
    const notes = this.notes.get(i)?.map((n) => Math.min(NOTE_DRAWN, Math.max(0, lt - n.at))) ?? '';
    // on screen, the pointer's lean and an effect that keeps moving make a new picture too
    const held = this.live ? this.tilt.of(i) : null;
    const lean = held ? [held.x, held.y, held.rx, held.ry, held.rz, held.scale].map((n) => n.toFixed(4)) : '';
    const moving = this.live && this.fx.has(this.faces[i]) ? Math.floor(lt * 60) : '';
    return `${i} ${this.faces[i].version} ${sp ? clamp01((lt - sp.start) / sp.duration) : ''} ${motion ? JSON.stringify(motion) : ''} ${notes} ${lean} ${moving}`;
  }

  /**
   * Card i by itself, face on, on nothing, `lt` seconds after its content started to show: for a GIF
   * of one card and for the web page. The canvas should have the shape of `cardFrame`.
   */
  renderCard(renderer: THREE.WebGLRenderer, i: number, lt: number): void {
    this.drawAlone(i, lt);
    const card = this.cards[i];
    const sp = this.faces[i].type.sticker;
    if (card.sticker && sp) card.sticker.setPeel(clamp01((lt - sp.start) / sp.duration));
    const { background } = this.scene;
    const { aspect, position } = this.camera;
    const at = position.clone();
    const alpha = renderer.getClearAlpha();
    this.scene.background = null;
    this.ground.visible = false;
    this.cards.forEach((c, j) => (c.group.visible = j === i));
    this.bursts.forEach((b) => (b.group.visible = false));
    const m = this.faces[i].type.motion?.(this.faces[i].data, lt);
    card.group.position.set(0, m?.dy ?? 0, 0);
    card.group.rotation.set(m?.rx ?? 0, m ? m.ry + Math.PI * m.turn : 0, 0);
    card.group.scale.setScalar(m?.s ?? 1);
    if (this.live) {
      // presented: the card leans with the pointer and carries its effect, as on the editor's screen
      const lean = this.tilt.of(i);
      if (lean) {
        card.group.rotation.x += lean.rx;
        card.group.rotation.y += lean.ry;
        card.group.rotation.z += lean.rz;
        card.group.scale.multiplyScalar(lean.scale);
      }
      this.lay(i, lt);
    }
    this.burstAt(i, lt, m?.s ?? 1);
    const frame = this.cardFrame(i);
    this.camera.aspect = frame.w / frame.h;
    // the face sits a little in front of the card's middle; the card stands low where notes go over it
    this.camera.position.set(0, frame.head / 2, frame.h / 2 / Math.tan((FOV * Math.PI) / 360) + 0.05);
    this.camera.updateProjectionMatrix();
    renderer.setClearAlpha(0);
    renderer.render(this.scene, this.camera);
    if (this.notes.has(i)) {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      const loose = (this.loose ??= new Overlay());
      loose.colors = this.overlay.colors;
      loose.type = this.type;
      loose.resize(size.x, size.y);
      loose.drawAlone(this.placeNotes(i, lt, 1, size.x, size.y), `#${(this.under as THREE.Color).getHexString?.() ?? 'ffffff'}`);
      loose.render(renderer);
    }
    renderer.setClearAlpha(alpha);
    this.scene.background = background;
    this.ground.visible = true;
    this.cards.forEach((c) => (c.group.visible = true));
    this.camera.aspect = aspect;
    this.camera.position.copy(at);
    this.camera.updateProjectionMatrix();
  }

  // ---- the header and footer, for whoever points at them ----------------------------------------
  /**
   * Where the header's parts and each footer in sight are in the picture `render` drew at `t`, as
   * fractions of it. The footer nearest to the viewer comes first among the footers.
   */
  chromeAt(t: number): ChromeSpot[] {
    // a video or a dive that has the screen hides everything else
    if (this.timeline.videos.some((s) => s && t > s.grow && t < s.back) || this.plungeAt(t) !== null) return [];
    const footers: (ChromeSpot & { far: number })[] = [];
    this.cards.forEach((card, i) => {
      const size = this.faceSizeOf(i);
      const shape = this.worldOf(i);
      const box = footerOn(this.faces[i].canvas);
      if (!box || !card.group.visible) return;
      card.face.updateWorldMatrix(true, false);
      const corners = [0, 1, 2, 3].map((c) => {
        const fx = box.x + (c % 2) * box.w;
        const fy = box.y + (c >> 1) * box.h;
        return new THREE.Vector3((fx / size.w - 0.5) * shape.w, (0.5 - fy / size.h) * shape.h, 0).applyMatrix4(card.face.matrixWorld).project(this.camera);
      });
      const xs = corners.map((p) => (p.x + 1) / 2);
      const ys = corners.map((p) => (1 - p.y) / 2);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const w = Math.max(...xs) - x;
      const h = Math.max(...ys) - y;
      const mid = [x + w / 2, y + h / 2] as const;
      if (mid[0] < 0 || mid[0] > 1 || mid[1] < 0 || mid[1] > 1) return;
      // seen from the front, with no other card over it
      const at = this.pointOnFace(i, ...mid);
      const over = at && this.cards.some((_, j) => {
        const o = j === i ? null : this.pointOnFace(j, ...mid);
        const its = this.faceSizeOf(j);
        return !!o && o.fx >= 0 && o.fx <= its.w && o.fy >= 0 && o.fy <= its.h && o.far < at.far - 0.001;
      });
      if (at && !over) footers.push({ key: 'footer', x, y, w, h, far: at.far });
    });
    footers.sort((a, b) => a.far - b.far);
    return [...this.overlay.headerSpots(this.timeline.shell(t)), ...footers.map(({ far: _far, ...spot }) => spot)];
  }

  /**
   * Which words of the header, the opening and the closing do not fit in the picture of `t`: they
   * leave the frame, or run into a card or into the header. The two ends make their words smaller to
   * fit, and past the smallest size cut them with "…": those are listed too.
   */
  misfitsAt(t: number): string[] {
    this.place(t);
    this.overlay.draw(this.timeline.shell(t));
    this.lastShell = '';
    const { width: W, height: H } = this.overlay.picture;
    const u = Math.min(W, H) / 1080;
    const cards = this.cards.flatMap((card, i) => {
      if (!card.group.visible) return [];
      const shape = this.worldOf(i);
      card.face.updateWorldMatrix(true, false);
      const corners = [0, 1, 2, 3].map((c) => new THREE.Vector3(((c % 2) - 0.5) * shape.w, (0.5 - (c >> 1)) * shape.h, 0).applyMatrix4(card.face.matrixWorld).project(this.camera));
      const xs = corners.map((p) => ((p.x + 1) / 2) * W);
      const ys = corners.map((p) => ((1 - p.y) / 2) * H);
      return [{ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }];
    });
    const spots = this.overlay.spots;
    const header = spots.filter((s) => s.key.startsWith('header.'));
    const touches = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean =>
      Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 6 * u && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 6 * u;
    const out = spots.filter((s) => {
      if (s.x < 16 * u || s.x + s.w > W - 16 * u || s.y < 0 || s.y + s.h > H) return true;
      return !s.key.startsWith('header.') && [...cards, ...header].some((b) => touches(s, b));
    });
    return [...new Set([...out.map((s) => s.key), ...this.overlay.cut])];
  }

  // ---- before and after: the viewer takes the divider -------------------------------------------
  /**
   * The before and after under a point of the picture `render` drew (`x`, `y` from 0 to 1), and how
   * far across its frame the point is. Null where there is none, or another card is in front.
   */
  compareAt(x: number, y: number): { card: number; split: number } | null {
    if (!this.faces.some((f) => f.compare)) return null;
    let near: { card: number; fx: number; fy: number; far: number } | null = null;
    for (let i = 0; i < this.cards.length; i++) {
      const { w, h } = this.faceSizeOf(i);
      const at = this.pointOnFace(i, x, y);
      if (at && at.fx >= 0 && at.fx <= w && at.fy >= 0 && at.fy <= h && (!near || at.far < near.far)) near = { card: i, ...at };
    }
    const found = near && this.across(near.card, near.fx, near.fy);
    return near && found?.inside ? { card: near.card, split: found.split } : null;
  }

  /** While card i's divider is held: where the point puts it, also outside the frame. */
  compareDrag(i: number, x: number, y: number): number | null {
    const at = this.pointOnFace(i, x, y);
    return at ? (this.across(i, at.fx, at.fy)?.split ?? null) : null;
  }

  /** The same for the picture `renderCard` draws of card i; `held` follows the pointer outside the frame. */
  compareOnCard(i: number, x: number, y: number, held = false): number | null {
    const size = this.faceSizeOf(i);
    const shape = this.worldOf(i);
    const frame = this.cardFrame(i);
    const found = this.across(i, ((x * frame.w - frame.room) / shape.w) * size.w, ((y * frame.h - frame.room - frame.head) / shape.h) * size.h);
    return found && (held || found.inside) ? found.split : null;
  }

  /** A point of the picture `renderCard` draws, on card i's face: 0 to 1 across and down it. */
  private onCardAt(i: number, x: number, y: number): { x: number; y: number } {
    const shape = this.worldOf(i);
    const frame = this.cardFrame(i);
    return { x: (x * frame.w - frame.room) / shape.w, y: (y * frame.h - frame.room - frame.head) / shape.h };
  }

  /** The pointer over that picture, or gone: every card leans to it when presented. */
  pointCard(i: number, at: { x: number; y: number } | null): void {
    const p = at && this.onCardAt(i, at.x, at.y);
    const edge = this.tilt.of(i) ? 0.05 : 0;
    const over = p && p.x >= -edge && p.x <= 1 + edge && p.y >= -edge && p.y <= 1 + edge;
    this.tilt.point(over ? { card: i, x: clamp01(p.x), y: clamp01(p.y), feel: this.feels.get(this.faces[i]) } : null);
  }

  /** The picture under a point of what `renderCard` draws, if one there can be looked at up close. */
  zoomAt(i: number, x: number, y: number): string | null {
    const p = this.onCardAt(i, x, y);
    const size = this.faceSizeOf(i);
    const [fx, fy] = [p.x * size.w, p.y * size.h];
    return this.faces[i].zooms.find((z) => fx >= z.x && fx <= z.x + z.w && fy >= z.y && fy <= z.y + z.h)?.src ?? null;
  }

  /** Puts card i's divider where the viewer holds it. */
  setSplit(i: number, split: number): void {
    const c = this.faces[i]?.compare;
    if (c) c.split = split;
  }

  /** The dividers move by themselves again. */
  clearSplits(): boolean {
    let held = false;
    for (const f of this.faces) {
      if (f.compare?.split == null) continue;
      f.compare.split = null;
      held = true;
    }
    return held;
  }

  private across(i: number, fx: number, fy: number): { split: number; inside: boolean } | null {
    const area = this.faces[i]?.compare?.area;
    if (!area) return null;
    return { split: magnet(clamp01((fx - area.x) / area.w)), inside: fx >= area.x && fx <= area.x + area.w && fy >= area.y && fy <= area.y + area.h };
  }

  /** Where the line of sight through a point of the picture meets card i's front, in face pixels. */
  private pointOnFace(i: number, x: number, y: number): { fx: number; fy: number; far: number } | null {
    const card = this.cards[i];
    if (!card?.group.visible) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), this.camera);
    card.face.updateWorldMatrix(true, false);
    const local = ray.ray.clone().applyMatrix4(card.face.matrixWorld.clone().invert());
    // behind the eye, or seen from the back
    if (local.direction.z >= 0) return null;
    const k = -local.origin.z / local.direction.z;
    const point = local.origin.clone().addScaledVector(local.direction, k);
    const size = this.faceSizeOf(i);
    const shape = this.worldOf(i);
    return {
      fx: (point.x / shape.w + 0.5) * size.w,
      fy: (0.5 - point.y / shape.h) * size.h,
      far: point.clone().applyMatrix4(card.face.matrixWorld).distanceTo(this.camera.position),
    };
  }

  /** The video on card i, if it has one, and how it takes the screen. */
  videoOn(i: number): { url: string; from: number; duration: number; fit: boolean } | null {
    const v = this.faces[i].video;
    return v ? { url: String(this.faces[i].data.image), from: v.from, duration: v.duration, fit: this.fitsVideo(i) } : null;
  }

  /** Puts the cards, their faces and their stickers where they are at `t`. */
  private place(t: number): Pose[] {
    const poses = this.posesAt(t);
    poses.forEach((p, i) => {
      const card = this.cards[i];
      const g = card.group;
      g.position.set(p.x, p.y, p.z);
      g.rotation.set(p.rx, p.ry, p.rz);
      g.scale.setScalar(p.s);

      const lean = this.live ? this.tilt.of(i) : null;
      if (lean) {
        g.rotation.x += lean.rx;
        g.rotation.y += lean.ry;
        g.rotation.z += lean.rz;
        g.scale.multiplyScalar(lean.scale);
      }
      this.burstAt(i, this.localTime(i, t), p.s);
      this.drawFace(i, this.liveTime(i, t));
      this.lay(i, this.liveTime(i, t));
      const peel = this.peelAt(i, t);
      if (card.sticker && peel !== null) card.sticker.setPeel(peel);
    });
    return poses;
  }

  /** Brings card i's burst to its local time `lt`, at the card's place; `s` is the pose's size. */
  private burstAt(i: number, lt: number, s: number): void {
    const burst = this.bursts.get(i);
    if (!burst) return;
    const g = this.cards[i].group;
    burst.group.visible = lt > 0 && lt < this.faces[i].duration && g.visible;
    if (!burst.group.visible) return;
    burst.group.position.copy(g.position);
    // the pop is the card's own, not the glow's
    burst.group.scale.setScalar(s / (this.faces[i].type.motion?.(this.faces[i].data, lt).s ?? 1));
    burst.set(lt);
  }

  /** Card i's notes at its local time `lt`, where its points are in a picture of `w` by `h`. */
  private placeNotes(i: number, lt: number, alpha: number, w: number, h: number): PlacedNote[] {
    const notes = this.notes.get(i);
    const card = this.cards[i];
    if (!notes || alpha <= 0.001 || !card.group.visible || notes.every((n) => lt <= n.at)) return [];
    const size = this.faceSizeOf(i);
    const world = this.worldOf(i);
    this.camera.updateMatrixWorld();
    const seen = (x: number, y: number): { x: number; y: number } => {
      const p = new THREE.Vector3((x / size.w - 0.5) * world.w, (0.5 - y / size.h) * world.h, 0);
      card.face.localToWorld(p).project(this.camera);
      return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
    };
    const places = (): { x: number; y: number; r: number }[] => {
      card.group.updateMatrixWorld(true);
      return notes.map((n) => {
        const at = seen(n.x, n.y);
        const rim = seen(n.x + n.r, n.y);
        return { x: Math.round(at.x), y: Math.round(at.y), r: Math.round(Math.hypot(rim.x - at.x, rim.y - at.y)) };
      });
    };
    // the words stand still while the card pops and shakes: its own motion is taken off, and off
    // again the pointer's lean to find where it rests
    const g = card.group;
    const was = { position: g.position.clone(), rotation: g.rotation.clone(), scale: g.scale.clone() };
    const m = this.faces[i].type.motion?.(this.faces[i].data, lt);
    const lean = this.live ? this.tilt.of(i) : null;
    if (m) {
      g.position.y -= m.dy * (g.scale.x / m.s / (lean?.scale ?? 1));
      g.rotation.x -= m.rx;
      g.rotation.y -= m.ry;
      g.scale.divideScalar(m.s);
    }
    const now = places();
    if (lean) {
      g.rotation.x -= lean.rx;
      g.rotation.y -= lean.ry;
      g.rotation.z -= lean.rz;
      g.scale.divideScalar(lean.scale);
    }
    const home = lean ? places() : now;
    g.position.copy(was.position);
    g.rotation.copy(was.rotation);
    g.scale.copy(was.scale);
    g.updateMatrixWorld(true);
    return notes.map((n, k) => ({
      text: n.text,
      side: n.side,
      ...now[k],
      home: home[k],
      // held still once drawn, so that a still picture stays one
      t: Math.round(Math.min(NOTE_DRAWN, Math.max(0, lt - n.at)) * 1000) / 1000,
      alpha: Math.round(alpha * 100) / 100,
    }));
  }

  /** Every card's notes at `t`, once the cards are placed. */
  private notesAt(t: number): PlacedNote[] {
    return [...this.notes.keys()].flatMap((i) => this.placeNotes(i, this.localTime(i, t), this.timeline.captionAlpha(i, t), this.width, this.height));
  }

  /** A card for the wall: its still picture. */
  private readonly onWall = (i: number): WallFace => {
    const face = this.drawStill(i);
    // a deck drawn small has each face at a smaller size already, which is far quicker to scale
    const canvas = this.faces[i].small?.canvas ?? face;
    return { canvas, radius: (this.faceRadius(i) * canvas.width) / face.width };
  };

  /**
   * As the wall comes in, the cards that left take their shadows with them: a long deck's pile,
   * however far out of the frame, would still shade a corner of it, and costs as much to draw.
   */
  private clearForWall(t: number): void {
    const { wall } = this.timeline;
    if (!wall) return;
    const { alpha } = wall.at(t);
    (this.ground.material as THREE.ShadowMaterial).opacity = GROUND_SHADE * (1 - alpha);
    for (const card of this.cards) card.group.visible = alpha < 1;
  }

  /** The wall of cards over the page and the cards that are leaving, under the words. */
  private drawWall(renderer: THREE.WebGLRenderer, t: number): void {
    const state = this.timeline.wall?.at(t);
    if (state && state.alpha > 0.001) this.cardWall?.render(renderer, this.onWall, state.time, state.alpha);
  }

  /**
   * Draws what `render` at `t` will need, pausing after each card, for a caller that has the time
   * to spread it out. Each pause says how far along it is, from 0 to 1. With `send`, each face that
   * will be seen also goes to the renderer, which is the other half of a first picture's wait.
   * `t` is asked for again at each card, for a caller whose time moves on meanwhile.
   */
  *warm(renderer: THREE.WebGLRenderer, t: () => number, send = false): Generator<number> {
    const n = this.faces.length;
    const veil = (at: number): number => this.timeline.wall?.at(at).alpha ?? 0;
    // a wall's own pictures, only for a time the wall is in
    const walled = this.cardWall !== null && veil(t()) > 0.001;
    const total = walled ? 2 * n : n;
    let done = 0;
    for (let i = 0; walled && i < n; i++) {
      this.cardWall?.ahead(this.onWall, renderer.capabilities.maxTextureSize, 1);
      yield ++done / total;
    }
    for (let i = 0; i < n; i++) {
      const at = t();
      this.drawFace(i, this.liveTime(i, at));
      if (send && this.inSight(i, at)) renderer.initTexture(this.faces[i].tex);
      yield ++done / total;
    }
  }

  /** Whether card i is in the picture at `t`: a face out of it is not sent to the renderer. */
  private inSight(i: number, t: number): boolean {
    // under a wall in full the cards are not seen
    if ((this.timeline.wall?.at(t).alpha ?? 0) >= 1) return false;
    const { group, face } = this.cards[i];
    const p = this.posesAt(t)[i];
    group.position.set(p.x, p.y, p.z);
    group.rotation.set(p.rx, p.ry, p.rz);
    group.scale.setScalar(p.s);
    group.updateMatrixWorld(true);
    this.camera.updateMatrixWorld();
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    return view.intersectsObject(face);
  }

  render(renderer: THREE.WebGLRenderer, t: number): void {
    // one card of the wall at a time ahead of the closing, before the cards are placed for this frame
    this.cardWall?.ahead(this.onWall, renderer.capabilities.maxTextureSize, 1);
    this.clearForWall(t);
    const poses = this.place(t);
    // the soft shadow only changes when a card (or a sticker lifting off one) moves
    const shadow = JSON.stringify([poses, this.faces.map((_, i) => [this.peelAt(i, t), this.live && this.tilt.of(i)])]);
    renderer.shadowMap.needsUpdate = shadow !== this.lastShadow;
    this.lastShadow = shadow;
    const shell = this.timeline.shell(t);
    const notes = this.notesAt(t);
    const words = JSON.stringify([shell, notes]);
    if (words !== this.lastShell) {
      this.overlay.draw(shell, notes);
      this.lastShell = words;
    }
    if (this.wall) {
      const k = this.blurAt(t);
      if (k !== this.lastWall) {
        this.wall.paint(k);
        this.wallTex!.needsUpdate = true;
        this.lastWall = k;
      }
    }
    this.shown = this.overlay.colorsFor(shell);
    const page = this.page(shell.tint);
    if (this.cover && shell.cover > 0) {
      const wall = this.wall;
      const behind = page?.canvas ?? (wall ? wall.canvas : `#${(this.under as THREE.Color).getHexString()}`);
      this.cover.paint(behind, page ? page.key : wall ? `wall ${this.lastWall}` : '', shell.cover, shell.coverAt);
      this.scene.background = this.cover.texture;
    } else this.scene.background = page?.tex ?? this.under;
    renderer.render(this.scene, this.camera);
    this.drawWall(renderer, t);
    this.overlay.render(renderer);
    this.plunge(renderer, t);
    this.screen(renderer, t);
  }

  /**
   * The picture at `t` apart from anything behind it, to lay over a wallpaper that is still being
   * placed: the cards with their shadows, and the page's words in the colors asked for.
   */
  layers(renderer: THREE.WebGLRenderer, t: number): { cards: HTMLCanvasElement; words: (colors: ShellColors) => HTMLCanvasElement } {
    const { background } = this.scene;
    this.scene.background = null;
    this.clearForWall(t);
    this.place(t);
    renderer.setClearColor(0, 0);
    renderer.shadowMap.needsUpdate = true;
    renderer.render(this.scene, this.camera);
    this.drawWall(renderer, t);
    this.scene.background = background;
    this.lastShadow = '';
    const copy = (from: HTMLCanvasElement): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.width = from.width;
      c.height = from.height;
      c.getContext('2d')!.drawImage(from, 0, 0);
      return c;
    };
    const cards = copy(renderer.domElement);
    const words = (colors: ShellColors): HTMLCanvasElement => {
      const usual = this.overlay.colors;
      this.overlay.colors = colors;
      // placed over the wallpaper itself, so no end's color is on it
      this.overlay.draw({ ...this.timeline.shell(t), tint: { intro: 0, outro: 0 } }, this.notesAt(t));
      const out = copy(this.overlay.picture);
      this.overlay.colors = usual;
      this.lastShell = '';
      return out;
    };
    return { cards, words };
  }
}
