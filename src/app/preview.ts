import * as THREE from 'three';
import { CARD_RADIUS, CARD_SHAPES } from '../engine/layout';
import { DeckScene } from '../engine/deck';
import { FORMAT_SIZE, type ChromeSpot, type DeckSpec, type Format } from '../engine/types';
import type { ExportOptions, ExportResult } from '../renderer/api';

export type PngKind = 'frame' | 'card' | 'post' | 'captioned';
/** The two pictures of a before and after, numbered so that they sort in that order in a carousel. */
const pairName = (side: 'Before' | 'After'): string => (side === 'Before' ? '1 Before' : '2 After');

export const pngOf = (c: HTMLCanvasElement): Promise<Uint8Array> =>
  new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? void b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab))) : reject(new Error('toBlob failed'))), 'image/png'),
  );

/** A copy of a card face with the corners of the card in the video, the outside see-through. */
function rounded(face: HTMLCanvasElement, radius?: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = face.width;
  c.height = face.height;
  const ctx = c.getContext('2d')!;
  const world = CARD_SHAPES[face.width > face.height ? '16:9' : '9:16'].w;
  ctx.beginPath();
  ctx.roundRect(0, 0, c.width, c.height, radius ?? (CARD_RADIUS / world) * c.width);
  ctx.clip();
  ctx.drawImage(face, 0, 0);
  return c;
}

/** A copy of a canvas at another size. */
function sized(from: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(from, 0, 0, width, height);
  return c;
}

/** What each picture is called, without the extension. */
export interface PngNames {
  opening: string;
  cards: string[];
  closing: string;
}

/** Lets ffmpeg finish the file; cancelling still works while it does. */
export async function finishExport(signal?: AbortSignal): Promise<ExportResult> {
  signal?.throwIfAborted();
  const stop = (): void => void window.api.exportAbort();
  signal?.addEventListener('abort', stop);
  try {
    return await window.api.exportEnd();
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

/**
 * How long one turn of drawing goes on before it gives way, in ms, counted after its first step:
 * that one may first have to wait for the last frame to be on screen.
 */
const TURN = 40;

/** How far a picture that is taking several turns to draw has got, in cards. */
export interface Drawing {
  done: number;
  total: number;
}

/**
 * Owns the WebGL renderer and the current DeckScene, outside React. The UI calls `setDeck` whenever
 * the project changes (the old scene is disposed once the new one is ready), and reads time/playing
 * through `subscribe`.
 */
export class Preview {
  readonly renderer: THREE.WebGLRenderer;
  private deck: DeckScene | null = null;
  private format: Format = '9:16';
  private t = 0;
  private playing = false;
  private stopAt: number | null = null;
  private dirty = true;
  private shown = ''; // what is on the canvas, to leave it alone while playing through a still moment
  private last = performance.now();
  private gen = 0;
  private retired: DeckScene | null = null;
  private built = 0; // counts the decks shown, so the UI can tell a new one
  private busy = false; // exporting: the preview loop must not touch the canvas
  /** The editor's own picture: effects move without repeating, and cards lean with the pointer. */
  interactive = false;
  /** Draws a picture that takes long over several frames, the one before it staying on screen. */
  inTurns = false;
  /** Places on cards to outline on the editor's screen, by card of the deck. */
  private marks: DeckScene['marks'] = new Map();

  mark(marks: DeckScene['marks']): void {
    this.marks = marks;
    this.dirty = true;
  }
  /** The canvas was just cleared: the next picture cannot wait. */
  private atOnce = false;
  private job: { deck: DeckScene; steps: Generator<number>; at: number; passes: number; far: number } | null = null;
  private progress: Drawing | null = null;
  private readonly watchers = new Set<() => void>();
  private raf = 0;
  private readonly listeners = new Set<() => void>();
  private readonly resizeObs: ResizeObserver | null;
  private version = 0;
  /** Resolves when no export is running; deck swaps wait for it so a video never mixes two decks. */
  private idle: Promise<void> = Promise.resolve();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly stage: HTMLElement | null,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // the deck says when a card has moved
    this.resizeObs = stage ? new ResizeObserver(() => this.layout()) : null;
    if (stage) this.resizeObs?.observe(stage);
    this.listenToDivider();
    this.listenToTilt();
    const loop = (now: number): void => {
      this.tick(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  // ---- state for the UI ------------------------------------------------------------------------
  /** Changes whenever time, play state, or the deck changes (for useSyncExternalStore). */
  get snapshot(): number {
    return this.version;
  }
  get time(): number {
    return this.t;
  }
  get isPlaying(): boolean {
    return this.playing;
  }
  /** Playing a single card's arrival again, not the video. */
  get isReplaying(): boolean {
    return this.playing && this.stopAt !== null;
  }
  get duration(): number {
    return this.deck?.duration ?? 0;
  }
  get currentFormat(): Format {
    return this.format;
  }
  get cardCount(): number {
    return this.deck?.cardCount ?? 0;
  }
  /** When card i dives into its art; null for a card without a dive. */
  diveOf(i: number): { start: number; end: number } | null {
    return this.deck?.diveSlot(i) ?? null;
  }

  cardTimes(i: number): { landing: number; revealed: number; holdEnd: number } | null {
    return this.deck && i >= 0 && i < this.deck.cardCount ? this.deck.cardTimes(i) : null;
  }
  get deckNumber(): number {
    return this.built;
  }
  /** The video cut into opening, cards and closing; null while there is no deck. */
  get parts(): DeckScene['parts'] | null {
    return this.deck?.parts ?? null;
  }

  get loopSeconds(): number {
    return this.deck?.loopSeconds ?? 0;
  }
  /** Where each part is complete and at rest. */
  get rest(): DeckScene['rest'] | null {
    return this.deck?.rest ?? null;
  }
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private notify(): void {
    this.version++;
    for (const l of this.listeners) l();
  }

  /** The picture still being drawn, when it did not fit in one frame. */
  get drawing(): Drawing | null {
    return this.progress;
  }
  // its own list, so that only what shows it is told at every step
  watchDrawing = (fn: () => void): (() => void) => {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  };

  // ---- control ---------------------------------------------------------------------------------
  /** Swaps in a new deck once its assets are loaded; stale calls (superseded by a newer one) are dropped. */
  async setDeck(spec: DeckSpec): Promise<void> {
    await this.idle;
    const my = ++this.gen;
    const next = new DeckScene(spec, this.renderer.capabilities.getMaxAnisotropy(), this.deck ?? undefined, { offscreen: !this.stage });
    try {
      await next.prepare();
    } catch (err) {
      next.dispose();
      throw err;
    }
    if (my !== this.gen) {
      next.dispose();
      return;
    }
    const prev = this.deck;
    next.takeOver(prev);
    this.deck = next;
    this.built++;
    next.onFrame = () => (this.dirty = true);
    this.applySize();
    // freed after the new one has drawn, so that the shaders they have in common stay compiled
    this.retire();
    this.retired = prev;
    this.t = Math.min(this.t, next.duration);
    this.dirty = true;
    this.notify();
  }

  /** Drops the current deck (the project has no cards) and blanks the canvas. */
  clear(): void {
    this.gen++;
    this.retire();
    this.deck?.dispose();
    this.deck = null;
    this.stopDrawing();
    this.shown = '';
    this.t = 0;
    this.playing = false;
    this.stopAt = null;
    this.renderer.setClearColor(0x17181b, 1);
    this.renderer.clear();
    this.notify();
  }

  setFormat(f: Format): void {
    if (f === this.format) return;
    this.format = f;
    this.layout();
  }

  /** A before and after on screen: its divider can be taken and moved, until time is moved. */
  private listenToDivider(): void {
    const canvas = this.canvas;
    let held: { card: number; pointer: number } | null = null;
    const point = (e: PointerEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height];
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.busy || !this.deck) return;
      const hit = this.deck.compareAt(...point(e));
      if (!hit) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      held = { card: hit.card, pointer: e.pointerId };
      this.deck.setSplit(hit.card, hit.split);
      this.dirty = true;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.busy || !this.deck) return;
      if (held?.pointer === e.pointerId) {
        const split = this.deck.compareDrag(held.card, ...point(e));
        if (split === null) return;
        this.deck.setSplit(held.card, split);
        this.dirty = true;
      } else canvas.style.cursor = this.deck.compareAt(...point(e)) ? 'ew-resize' : '';
    });
    const release = (): void => {
      held = null;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  /** A card with a foil that leans: it follows the pointer over it (engine/tilt.ts). */
  private listenToTilt(): void {
    const point = (e: PointerEvent): void => {
      if (!this.interactive || this.busy || !this.deck) return;
      const r = this.canvas.getBoundingClientRect();
      this.deck.pointAt({ x: (e.clientX - r.x) / r.width, y: (e.clientY - r.y) / r.height });
    };
    const leave = (): void => void this.deck?.pointAt(null);
    this.canvas.addEventListener('pointermove', point);
    this.canvas.addEventListener('pointerdown', point);
    this.canvas.addEventListener('pointerleave', leave);
    this.canvas.addEventListener('pointercancel', leave);
  }

  /** Lets the dividers move by themselves again. */
  private letGo(): void {
    if (this.deck?.clearSplits()) this.dirty = true;
  }

  seek(t: number): void {
    this.letGo();
    this.t = Math.min(Math.max(t, 0), this.duration);
    this.stopAt = null;
    this.dirty = true;
    this.notify();
  }

  play(from?: number, stopAt?: number): void {
    this.letGo();
    if (from !== undefined) this.t = Math.min(Math.max(from, 0), this.duration);
    else if (this.t >= this.duration - 0.01) this.t = 0;
    this.stopAt = stopAt ?? null;
    this.playing = true;
    this.last = performance.now();
    this.notify();
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.stopAt = null;
    this.notify();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect();
    this.retire();
    this.deck?.dispose();
    this.renderer.dispose();
  }

  // ---- layout + drawing ------------------------------------------------------------------------
  /** Fits the canvas into the stage at the current format's aspect ratio. */
  layout(): void {
    if (this.busy) return;
    const { width, height } = FORMAT_SIZE[this.format];
    const aspect = width / height;
    const maxW = Math.max(40, this.stage?.clientWidth ?? 540);
    const maxH = Math.max(40, this.stage?.clientHeight ?? 960);
    let w = maxW;
    let h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    this.canvas.style.width = `${Math.floor(w)}px`;
    this.canvas.style.height = `${Math.floor(h)}px`;
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setSize(Math.floor(w), Math.floor(h), false);
    this.applySize();
    this.dirty = true;
    this.atOnce = true;
  }

  private applySize(): void {
    if (!this.deck) return;
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.deck.setSize(buf.x, buf.y);
  }

  /** Draws the scene at time `t` (the single path used by preview, stills and export). */
  renderAt(t: number): void {
    this.deck?.render(this.renderer, t);
  }

  /** Brings the opening's video to `t` before a still of that moment is drawn (deck.ts). */
  async seekOpening(t: number): Promise<void> {
    await this.deck?.seekOpening(t);
  }

  /** Where the header and footer are in the picture on screen, as fractions of it. */
  chromeAt(): ChromeSpot[] {
    return this.busy ? [] : (this.deck?.chromeAt(this.t) ?? []);
  }

  /** Which words of the header and the two ends do not fit at `t` (deck.ts). */
  misfits(t: number): string[] {
    return this.deck?.misfitsAt(t) ?? [];
  }

  /** Face canvas of card i at local time `lt` (for review stills). */
  faceAt(i: number, lt: number): HTMLCanvasElement | null {
    return this.deck ? this.deck.drawFace(i, lt) : null;
  }

  get deckInfo(): { count: number; typeOf: (i: number) => string } | null {
    const d = this.deck;
    return d ? { count: d.cardCount, typeOf: (i) => d.typeOf(i) } : null;
  }

  /** One turn of drawing what the picture needs; true once it is all there. */
  private drawTurn(deck: DeckScene): boolean {
    const start = (): Generator<number> => deck.warm(this.renderer, () => this.t, true);
    if (this.job?.deck !== deck) this.job = { deck, steps: start(), at: this.t, passes: 1, far: 0 };
    const job = this.job;
    let until = 0;
    for (;;) {
      const step = job.steps.next();
      if (step.done) {
        // the time moved on meanwhile: the cards are gone over again, quickly for those unchanged.
        // Not for ever, so that a picture always comes, however much is asked in the meantime.
        if (job.at === this.t || job.passes >= 3) return true;
        job.steps = start();
        job.at = this.t;
        job.passes++;
        continue;
      }
      job.far = Math.max(job.far, step.value);
      const now = performance.now();
      until ||= now + TURN;
      if (now >= until) break;
    }
    const total = deck.cardCount;
    this.report({ done: Math.floor(job.far * total), total });
    return false;
  }

  private stopDrawing(): void {
    this.job = null;
    this.report(null);
  }

  private report(next: Drawing | null): void {
    if (next?.done === this.progress?.done && next?.total === this.progress?.total) return;
    this.progress = next;
    for (const l of this.watchers) l();
  }

  private retire(): void {
    this.retired?.dispose();
    this.retired = null;
  }

  private tick(now: number): void {
    if (this.busy) {
      this.stopDrawing();
      return;
    }
    this.deck?.syncVideo(this.t, this.playing);
    let moved = false;
    if (this.playing) {
      this.t += (now - this.last) / 1000;
      if (this.stopAt !== null && this.t >= this.stopAt) {
        this.t = Math.min(this.stopAt, this.duration);
        this.playing = false;
        this.stopAt = null;
      } else if (this.t > this.duration) {
        this.t = 0;
        this.letGo();
      }
      this.deck?.syncVideo(this.t, this.playing);
      moved = true;
      this.notify();
    }
    const dt = (now - this.last) / 1000;
    this.last = now;
    if (this.deck) {
      this.deck.live = this.interactive;
      this.deck.marks = this.marks;
      if (this.interactive && this.deck.stepTilt(dt, this.playing)) this.dirty = true;
    }
    if (this.deck && (this.dirty || (moved && this.deck.signature(this.t) !== this.shown))) {
      // playing keeps time, and the first picture has nothing to leave on screen meanwhile
      const mayWait = this.inTurns && !this.playing && !this.atOnce && this.shown !== '';
      if (mayWait && !this.drawTurn(this.deck)) return;
      this.atOnce = false;
      this.stopDrawing();
      this.renderAt(this.t);
      this.shown = this.deck.signature(this.t);
      this.dirty = false;
      this.retire();
    }
  }

  // ---- export ----------------------------------------------------------------------------------
  /** Renders every frame at the given size and streams it to ffmpeg through the main process. */
  async exportMp4(opts: ExportOptions, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<ExportResult> {
    if (!this.deck) throw new Error('Nothing to export');
    const { width, height, fps } = opts;
    this.pause();
    let release!: () => void;
    this.idle = new Promise<void>((r) => (release = r));
    this.busy = true;
    // one frame may be on its way to ffmpeg while the next is drawn
    let sent: Promise<void> = Promise.resolve();
    try {
      this.letGo();
      signal?.throwIfAborted();
      this.deck.live = false;
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(width, height, false);
      this.deck.setSize(width, height);
      this.deck.syncVideo(-1, false);
      // while a video has the whole screen, ffmpeg takes it straight from the file: the frames
      // underneath are not drawn, the last one is just sent again
      const videos = this.deck.videoSegments();
      const covered = videos.map((v) => {
        const first = Math.ceil(v.start * fps);
        return { first, end: first + Math.floor(v.duration * fps) };
      });
      const frames = Math.round(this.deck.duration * fps);
      await window.api.exportStart({ ...opts, seconds: frames / fps, videos: videos.map((v, i) => ({ ...v, start: covered[i].first / fps })), sound: this.deck.openingSound() ?? undefined });
      const gl = this.renderer.getContext();
      const buf = new Uint8Array(width * height * 4);
      let drawn = '';
      // the bytes of a frame are copied when it is sent
      const send = async (next: () => Promise<void>): Promise<void> => {
        await sent;
        sent = next();
        sent.catch(() => {}); // the error is thrown by the next await
      };
      for (let i = 0; i < frames; i++) {
        signal?.throwIfAborted();
        const under = covered.some((c) => i > c.first && i < c.end - 1);
        if (!under) await this.deck.seekOpening(i / fps);
        const signature = under ? drawn : this.deck.signature(i / fps);
        // a frame equal to the one before is not drawn again, only sent again
        if (signature === drawn) await send(() => window.api.exportRepeat());
        else {
          this.renderAt(i / fps);
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
          await send(() => window.api.exportFrame(buf));
          drawn = signature;
        }
        if (i % 15 === 0) onProgress?.(i, frames);
      }
      await sent;
      onProgress?.(frames, frames);
      return await finishExport(signal);
    } catch (err) {
      // the frame on its way is let through first: ffmpeg stopping under it would leave it waiting
      await sent.catch(() => {});
      await window.api.exportAbort();
      throw err;
    } finally {
      this.busy = false;
      release();
      this.layout();
    }
  }

  /**
   * One PNG per part of the deck. `frame`: the video's picture at rest, opening and closing included,
   * at `width` x `height`. `card`: each card alone at its own size, with see-through corners; in a
   * 4:5 deck a before and after makes two of these, one of each.
   * `post` (for a 4:5 deck): each card fills its picture, the two ends are as on screen, and a before
   * and after makes two pictures, one of each. `captioned` (the other way for a post): every picture
   * is as on screen, words around the card included, and a before and after makes two all the same.
   */
  async exportPngs(
    kind: PngKind,
    { width, height }: { width: number; height: number },
    write: (name: string, png: Uint8Array) => Promise<void>,
    names: PngNames,
    onProgress?: (done: number, total: number) => void,
    /** How a canvas becomes a PNG; it must take its copy at once. */
    encode: (canvas: HTMLCanvasElement) => Promise<Uint8Array> = pngOf,
  ): Promise<number> {
    const deck = this.deck;
    if (!deck) throw new Error('Nothing to export');
    this.pause();
    let release!: () => void;
    this.idle = new Promise<void>((r) => (release = r));
    this.busy = true;
    try {
      this.letGo();
      deck.live = false;
      deck.named = kind === 'card';
      // a card by itself is drawn on its own canvas: the scene's size does not come into it
      if (kind !== 'card') {
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(width, height, false);
        deck.setSize(width, height);
      }
      const { opening, cards, closing } = deck.rest;
      const scene = (t: number) => (): HTMLCanvasElement => {
        this.renderAt(t);
        return this.canvas;
      };
      const card = (i: number, face = (): HTMLCanvasElement => deck.drawStill(i)) => (): HTMLCanvasElement => rounded(face(), deck.faceRadius(i));
      const post = kind === 'post';
      const captioned = kind === 'captioned';
      const pairs = post || captioned;
      const files: [string, () => HTMLCanvasElement][] = captioned
        ? cards.flatMap((t, i): [string, () => HTMLCanvasElement][] => {
            if (!deck.hasCompare(i)) return [[`${names.cards[i]}.png`, scene(t)]];
            const held = (side: 'Before' | 'After') => (): HTMLCanvasElement => {
              deck.holdCard(i, side);
              this.renderAt(t);
              deck.holdCard(i, null);
              return this.canvas;
            };
            return (['Before', 'After'] as const).map((side) => [`${names.cards[i]} - ${pairName(side)}.png`, held(side)]);
          })
        : post
        ? cards.flatMap((_, i): [string, () => HTMLCanvasElement][] => {
            const full = (face: () => HTMLCanvasElement) => (): HTMLCanvasElement => sized(face(), width, height);
            if (deck.ownShape(i)) return [[`${names.cards[i]}.png`, () => deck.drawPost(i, width, height)]];
            if (!deck.hasCompare(i)) return [[`${names.cards[i]}.png`, full(() => deck.drawStill(i))]];
            return (['Before', 'After'] as const).map((side) => [`${names.cards[i]} - ${pairName(side)}.png`, full(() => deck.drawSide(i, side))]);
          })
        : cards.flatMap((t, i): [string, () => HTMLCanvasElement][] => {
            if (kind === 'frame') return [[`${names.cards[i]}.png`, scene(t)]];
            if (deck.format !== '4:5' || !deck.hasCompare(i)) return [[`${names.cards[i]}.png`, card(i)]];
            return (['Before', 'After'] as const).map((side) => [`${names.cards[i]} - ${pairName(side)}.png`, card(i, () => deck.drawSide(i, side))]);
          });
      if (kind === 'frame' || pairs) {
        if (opening !== null && pairs && deck.openingCompares) {
          const held = (side: 0 | 1) => (): HTMLCanvasElement => {
            deck.holdOpening(side);
            this.renderAt(opening);
            deck.holdOpening(null);
            return this.canvas;
          };
          files.unshift([`${names.opening} - ${pairName('Before')}.png`, held(0)], [`${names.opening} - ${pairName('After')}.png`, held(1)]);
        } else if (opening !== null) files.unshift([`${names.opening}.png`, scene(opening)]);
        if (closing !== null) files.push([`${names.closing}.png`, scene(closing)]);
      }
      // Pictures are encoded a few at a time, which is most of the wait, and written in order.
      let written = Promise.resolve();
      const queue: Promise<void>[] = [];
      let done = 0;
      onProgress?.(0, files.length);
      for (const [name, draw] of files) {
        // the encoder takes its copy at once, so the canvas is free for the next picture
        if (opening !== null && name === `${names.opening}.png`) await deck.seekOpening(opening);
        const png = encode(draw());
        png.catch(() => {}); // thrown where it is written
        written = written.then(async () => {
          await write(name, await png);
          onProgress?.(++done, files.length);
        });
        written.catch(() => {});
        queue.push(written);
        if (queue.length >= 4) await queue.shift();
      }
      await written;
      return files.length;
    } finally {
      deck.named = false;
      this.busy = false;
      release();
      this.layout();
    }
  }

  /** Review stills at an exact size (used by the --stills mode). */
  setCaptureSize(width: number, height: number): void {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.deck?.setSize(width, height);
  }
}
