/**
 * The deck as a web page: one card at a time, moved through with the arrows or the ← → keys. The
 * cards are drawn by the same code as the video. Framework-free: the exported HTML file and the
 * app's preview of it both use this.
 */
import * as THREE from 'three';
import { framingOf } from '../cards/framing';
import { frameOf, loadPicture } from '../cards/picture';
import { DeckScene } from '../engine/deck';
import { Backdrop, ON_DARK, ON_LIGHT } from '../engine/wallpaper';
import { fontStack } from '../engine/fonts';
import { DARK_SHELL, LIGHT_SHELL } from '../engine/overlay';
import { FORMAT_SIZE, type DeckSpec } from '../engine/types';
import './player.css';

/** How long the arrows stay after the mouse stops. */
export const ARROWS_IDLE_MS = 2000;

export type Page = { kind: 'opening' } | { kind: 'card'; index: number } | { kind: 'closing' };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  parent.appendChild(node);
  return node;
};

const arrow = (dir: 'prev' | 'next', parent: HTMLElement): HTMLButtonElement => {
  const b = el('button', `cp-arrow cp-${dir}`, parent);
  b.type = 'button';
  b.setAttribute('aria-label', dir === 'prev' ? 'Previous' : 'Next');
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${dir === 'prev' ? 'M15 4 7 12l8 8' : 'M9 4l8 8-8 8'}"/></svg>`;
  return b;
};

/** The wallpaper framed and shaded for the page, and which way the words go on it. */
async function wallOf(spec: DeckSpec): Promise<{ url: string; light: boolean } | null> {
  const wall = spec.wallpaper;
  if (!wall) return null;
  const picture = await loadPicture(wall.image).catch(() => null);
  if (!picture) return null;
  const { width, height } = FORMAT_SIZE[spec.format ?? '9:16'];
  const out = new Backdrop(frameOf(picture), framingOf(wall.frame), 0);
  out.resize(width, height);
  out.paint(0);
  return { url: out.canvas.toDataURL('image/jpeg', 0.9), light: out.light };
}

export interface Player {
  go(page: number): void;
  destroy(): void;
  /** The page shown, from 0. */
  readonly at: number;
  readonly pages: readonly Page[];
  readonly root: HTMLElement;
  readonly holder: HTMLElement;
  readonly video: HTMLVideoElement;
  readonly deck: DeckScene;
  /** Card i drawn as a still picture, on a canvas of its own. */
  still(i: number, width: number): HTMLCanvasElement;
}

/**
 * Builds the page inside `root`. `keys` listens to the whole window, for a page of its own. `live`,
 * for presenting, lets cards lean with the pointer and carry their effects. `onPage` hears of every
 * page as it comes up.
 */
export async function mountPlayer(root: HTMLElement, spec: DeckSpec, { keys = true, start = 0, live = false, onPage = (_at: number): void => undefined } = {}): Promise<Player> {
  const format = spec.format ?? '9:16';
  const page = document.createElement('div');
  page.className = 'cards-player';
  const wall = await wallOf(spec);
  const shell = wall ? (wall.light ? ON_LIGHT : ON_DARK) : (spec.shell ?? (isDark(spec.background) ? DARK_SHELL : LIGHT_SHELL));
  page.style.setProperty('--bg', spec.background ?? '#e7e4df');
  if (wall) {
    // the two ends draw the wallpaper themselves; around them, and behind a card alone, the page does
    const behind = page.appendChild(document.createElement('div'));
    behind.className = 'cp-wall';
    behind.style.backgroundImage = `url("${wall.url}")`;
    behind.style.setProperty('--blur', `${spec.wallpaper!.blur * 36}px`);
  }
  page.style.setProperty('--strong', shell.strong);
  page.style.setProperty('--text', shell.text);
  page.style.setProperty('--muted', shell.muted);
  page.style.setProperty('--title', fontStack(spec.fonts?.title ?? 'Figtree'));
  page.style.setProperty('--body', fontStack(spec.fonts?.body ?? 'Figtree'));

  const header = el('header', 'cp-head', page);
  el('b', '', header).textContent = spec.header.brand.trim();
  el('span', '', header).textContent = spec.header.suffix.trim();
  const count = el('span', 'cp-count', page);
  count.setAttribute('aria-live', 'polite');
  const stage = el('main', 'cp-stage', page);
  const holder = el('div', 'cp-holder', stage);
  const canvas = el('canvas', '', holder);
  const video = el('video', '', holder);
  video.playsInline = true;
  video.controls = true;
  const caption = el('footer', 'cp-caption', page);
  const kicker = el('small', '', caption);
  const line = el('p', '', caption);
  const prev = arrow('prev', page);
  const next = arrow('next', page);
  root.appendChild(page);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const deck = new DeckScene(spec, renderer.capabilities.getMaxAnisotropy());
  deck.live = live;
  try {
    await deck.prepare();
  } catch (err) {
    deck.dispose();
    renderer.dispose();
    page.remove();
    throw err;
  }

  const pages: Page[] = [
    ...(spec.intro.hidden ? [] : [{ kind: 'opening' } as const]),
    ...spec.cards.map((_, index) => ({ kind: 'card', index }) as const),
    ...(spec.outro.hidden ? [] : [{ kind: 'closing' } as const]),
  ];
  let at = Math.min(Math.max(start, 0), pages.length - 1);
  let since = performance.now();
  let shown = '';
  let raf = 0;
  let videoShown = false;

  const captionOf = (i: number): { kicker: string; line: string } => deck.captionsAt(deck.rest.cards[i]) ?? { kicker: '', line: '' };

  /** Sizes the canvas for the current page: a card alone, or the whole frame for the two ends. */
  const layout = (): void => {
    const p = pages[at];
    const u = Math.min(page.clientWidth / 1920, page.clientHeight / 1080);
    const tall = page.clientHeight > page.clientWidth;
    page.style.setProperty('--u', `${tall ? Math.min(page.clientWidth / 1080, page.clientHeight / 1920) * 1.5 : u}px`);
    const size = p.kind === 'card' ? deck.cardFrame(p.index) : { w: FORMAT_SIZE[format].width, h: FORMAT_SIZE[format].height };
    const maxW = stage.clientWidth;
    const maxH = stage.clientHeight;
    const k = Math.min(maxW / size.w, maxH / size.h);
    const w = Math.max(2, Math.floor(size.w * k));
    const h = Math.max(2, Math.floor(size.h * k));
    holder.style.width = `${w}px`;
    holder.style.height = `${h}px`;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    if (p.kind !== 'card') deck.setSize(renderer.domElement.width, renderer.domElement.height);
    if (p.kind === 'card') {
      const frame = deck.cardFrame(p.index);
      video.style.inset = `${((frame.room + frame.head) / frame.h) * 100}% ${(frame.room / frame.w) * 100}% ${(frame.room / frame.h) * 100}%`;
      video.style.width = `${(1 - (2 * frame.room) / frame.w) * 100}%`;
      video.style.height = `${(1 - (2 * frame.room + frame.head) / frame.h) * 100}%`;
    }
    shown = '';
  };

  const enter = (): void => {
    deck.clearSplits();
    canvas.style.cursor = '';
    const p = pages[at];
    // a finger on a before and after moves the divider rather than the page
    canvas.style.touchAction = p.kind === 'card' && spec.cards[p.index].blocks?.includes('compare') ? 'none' : '';
    page.dataset.kind = p.kind;
    // an end with a color of its own has it around the picture too
    const own = p.kind === 'opening' ? (spec.intro.template === 'picture' && spec.intro.image ? undefined : spec.intro.color) : p.kind === 'closing' ? spec.outro.color : undefined;
    page.toggleAttribute('data-own', !!own);
    page.style.setProperty('--own', own ? `linear-gradient(${own.top}, ${own.bottom})` : 'none');
    prev.disabled = at === 0;
    next.disabled = at === pages.length - 1;
    count.textContent = p.kind === 'card' ? `${p.index + 1} / ${spec.cards.length}` : '';
    const c = p.kind === 'card' ? captionOf(p.index) : { kicker: '', line: '' };
    kicker.textContent = c.kicker;
    line.textContent = c.line;
    video.pause();
    video.removeAttribute('src');
    video.hidden = true;
    videoShown = false;
    deck.runOpening(p.kind === 'opening');
    layout();
    holder.classList.remove('cp-in');
    void holder.offsetWidth; // so that the entrance plays again
    holder.classList.add('cp-in');
    since = performance.now();
    onPage(at);
  };

  const showVideo = (i: number): void => {
    const v = deck.videoOn(i);
    videoShown = true;
    if (!v) return;
    video.src = v.url;
    video.style.objectFit = v.fit ? 'contain' : 'cover';
    video.hidden = false;
    video.currentTime = v.from;
    video.ontimeupdate = () => {
      if (video.currentTime >= v.from + v.duration) video.pause();
    };
    // with sound if the browser allows it, which it does once the page has been clicked
    void video.play().catch(() => {
      video.muted = true;
      void video.play().catch(() => undefined);
    });
  };

  let before = performance.now();
  const draw = (now: number): void => {
    raf = requestAnimationFrame(draw);
    if (live) deck.stepTilt(Math.max(0, now - before) / 1000, true);
    before = now;
    const p = pages[at];
    const lt = (now - since) / 1000;
    if (p.kind === 'card') {
      const sig = deck.cardSignature(p.index, lt);
      if (sig !== shown) {
        deck.renderCard(renderer, p.index, lt);
        shown = sig;
      }
      if (!videoShown && lt > deck.faceDuration(p.index) + 0.6) showVideo(p.index);
      return;
    }
    const { opening, closing } = deck.parts;
    const t = p.kind === 'opening' ? Math.min(lt, deck.rest.opening ?? opening!.end) : Math.min(closing!.start + lt, deck.duration - 0.05);
    const sig = deck.signature(t);
    if (sig !== shown) {
      renderer.shadowMap.needsUpdate = true;
      deck.render(renderer, t);
      shown = sig;
    }
  };

  // a before and after: the divider moves by itself until the viewer takes it
  let held: number | null = null;
  const across = (e: PointerEvent): number | null => {
    const p = pages[at];
    if (p.kind !== 'card') return null;
    const r = canvas.getBoundingClientRect();
    return deck.compareOnCard(p.index, (e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height, held === e.pointerId);
  };
  const move = (e: PointerEvent): void => {
    const p = pages[at];
    const split = across(e);
    canvas.style.cursor = split === null ? '' : 'ew-resize';
    if (held === e.pointerId && p.kind === 'card' && split !== null) deck.setSplit(p.index, split);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || across(e) === null) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    held = e.pointerId;
    move(e);
  });
  canvas.addEventListener('pointermove', move);
  const release = (): void => {
    held = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  const go = (to: number): void => {
    const n = Math.min(Math.max(to, 0), pages.length - 1);
    if (n === at) return;
    page.dataset.from = n > at ? 'right' : 'left';
    at = n;
    enter();
  };
  prev.onclick = () => go(at - 1);
  next.onclick = () => go(at + 1);

  let idle = 0;
  const wake = (): void => {
    page.classList.remove('cp-idle');
    window.clearTimeout(idle);
    idle = window.setTimeout(() => page.classList.add('cp-idle'), ARROWS_IDLE_MS);
  };
  page.addEventListener('mousemove', wake);
  page.addEventListener('touchstart', wake, { passive: true });
  wake();

  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.target instanceof HTMLVideoElement) return; // there the arrows move through the video
    e.preventDefault();
    go(at + (e.key === 'ArrowRight' ? 1 : -1));
  };
  if (keys) window.addEventListener('keydown', onKey);

  const resize = new ResizeObserver(layout);
  resize.observe(page);
  enter();
  raf = requestAnimationFrame(draw);

  return {
    go,
    get at() {
      return at;
    },
    pages,
    root: page,
    holder,
    video,
    deck,
    still: (i, width) => {
      // the face as a video leaves it, at rest
      const face = deck.drawStill(i);
      const out = document.createElement('canvas');
      out.width = width;
      out.height = Math.round((width * face.height) / face.width);
      out.getContext('2d')!.drawImage(face, 0, 0, out.width, out.height);
      shown = '';
      return out;
    },
    destroy: () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(idle);
      window.removeEventListener('keydown', onKey);
      resize.disconnect();
      video.pause();
      video.removeAttribute('src');
      deck.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      page.remove();
    },
  };
}

function isDark(hex: string | undefined): boolean {
  const n = parseInt((hex ?? '#e7e4df').slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 < 0.45;
}
