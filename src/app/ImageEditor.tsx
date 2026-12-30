/**
 * "Edit image": a card with its picture, or the video with its wallpaper, dragged and zoomed in
 * place. Nothing is changed until Done, and the file itself never is.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { rendererFor } from '../cards';
import { blurred, drawFramed, framedRect, framingOf, MAX_ZOOM, sideFraming, UNFRAMED, type Box, type Framing, type Side } from '../cards/framing';
import { IMAGE_CORNER } from '../cards/blocks/image';
import { frameOf, loadPicture, type Still } from '../cards/picture';
import { faceSize } from '../engine/faces';
import { typeface } from '../engine/fonts';
import type { Project } from '../project/schema';
import { cardFace } from './thumbs';

/** What the editor moves pictures on: a card, or the whole video. */
export interface Surface {
  /** One per picture being framed. */
  stills: Still[];
  /** Draws it at rest with picture `i` framed like this; `words` off leaves the picture alone on it. Answers where the picture goes. */
  paint: (i: number, f: Framing, words: boolean) => Box;
  face: HTMLCanvasElement;
}

/** A picture to frame: the card's own, or one side of its before and after. */
export interface Target {
  asset: string;
  side?: Side;
  /** The card's field the picture is in, when it is not `image`. */
  field?: string;
  /** What to call it when it shares the card with another: "Image 1", "Image 2". */
  name?: string;
}

/** Where the framing of a target is kept in its card's data. */
export const frameKey = ({ side, field }: Target): string => (side ? `compare${side}Frame` : `${field ?? 'image'}Frame`);

/** A card as a surface, for the pictures of `targets`. `first` is the one it opens on, framed as it is. */
export async function cardSurface(project: Project, cardId: string, targets: Target[], urlOf: (a: string) => string | undefined, first: [number, Framing]): Promise<Surface> {
  const position = project.cards.findIndex((c) => c.id === cardId);
  const input = cardFace(project, cardId, urlOf, position);
  const type = rendererFor(input);
  const data: Record<string, unknown> = { ...(type.defaults as Record<string, unknown>), ...input.data };
  const urls = targets.map(({ asset }) => urlOf(asset));
  if (urls.some((u) => !u)) throw new Error('missing');
  const [prepared, ...pictures] = await Promise.all([type.prepare ? type.prepare(data, input.theme) : null, ...urls.map((u) => loadPicture(u!))]);
  const stills = pictures.map((p) => frameOf(p));
  const fs = type.shape ?? faceSize(input.format);
  const face = document.createElement('canvas');
  face.width = fs.w;
  face.height = fs.h;
  const ctx = face.getContext('2d')!;
  let area: Box = { x: 0, y: 0, w: fs.w, h: fs.h };
  const card = (i: number, f: Framing): void => {
    const { side } = targets[i];
    const key = frameKey(targets[i]);
    ctx.reset();
    ctx.imageSmoothingQuality = 'high';
    type.draw(
      { ctx, w: fs.w, h: fs.h, theme: input.theme, type: typeface(input.fonts), brand: input.brand, footer: input.footer, index: input.index, total: input.total, onPicture: (b) => (area = { ...b }) },
      // of two pictures, the card is asked where this one is
      { ...data, [key]: f, ...(side ? { compareShow: side } : {}), ...(targets[i].name ? { imageShow: targets[i].field === 'image2' ? 1 : 0 } : {}) },
      prepared,
      type.duration(data),
    );
  };
  // once first, to learn where on the card the picture is
  card(...first);
  const paint = (i: number, f: Framing, words: boolean): Box => {
    if (words) card(i, f);
    else {
      ctx.reset();
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = input.theme.top;
      ctx.fillRect(0, 0, fs.w, fs.h);
      ctx.save();
      if (area.w < fs.w) {
        ctx.beginPath();
        ctx.roundRect(area.x, area.y, area.w, area.h, IMAGE_CORNER);
        ctx.clip();
      }
      drawFramed(ctx, stills[i], area, f);
      ctx.restore();
    }
    return area;
  };
  return { stills, paint, face };
}

/** How far past an edge a drag shows, as a share of how far the hand went. */
const RESIST = 0.35;
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const rubber = (v: number): number => (v < 0 ? v * RESIST : v > 1 ? 1 + (v - 1) * RESIST : v);
const percent = (zoom: number): string => `${Math.round(zoom * 100)}%`;

export function ImageEditor({
  title = 'Edit image',
  toggle = 'Card text',
  about = 'Picture on the card',
  targets,
  initial,
  load,
  start = 0,
  origin,
  onCancel,
  onDone,
}: {
  title?: string;
  /** The switch that leaves the picture alone. */
  toggle?: string;
  /** What the stage holds, for screen readers. */
  about?: string;
  /** One picture, or the two screens of a before and after. */
  targets: Target[];
  /** How each is framed now. */
  initial: Framing[];
  /** Gets the surface ready; `first` is the picture shown first and its framing. */
  load: (first: [number, Framing]) => Promise<Surface>;
  /** Which of them it opens on. */
  start?: number;
  /** The button that opened it: the window grows from there. */
  origin: DOMRect | null;
  onCancel: () => void;
  /** A framing for each of the targets, in order. */
  onDone: (frames: Framing[]) => void;
}): React.JSX.Element {
  const [frames, setFrames] = useState<Framing[]>(initial);
  const [at, setAt] = useState(start);
  const shown = useRef(at);
  shown.current = at;
  const frame = frames[at];
  const setFrame = useCallback((next: Framing | ((f: Framing) => Framing)) => {
    const i = shown.current;
    setFrames((all) => all.map((f, k) => (k === i ? (typeof next === 'function' ? next(f) : next) : f)));
  }, []);
  const [words, setWords] = useState(true);
  const [loaded, setLoaded] = useState<Surface | null>(null);
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const stage = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // where the card and the picture's area are on the stage, for the pointer
  const layout = useRef<{ x: number; y: number; s: number; area: Box } | null>(null);
  const live = useRef(frame);
  live.current = frame;
  const settling = useRef(0);

  useEffect(() => {
    let on = true;
    load([shown.current, live.current]).then(
      (surface) => on && setLoaded(surface),
      () => on && setFailed(true),
    );
    return () => {
      on = false;
    };
    // the deck cannot change while this window is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const el = stage.current!;
    const measure = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // grows from the button that opened it
  useLayoutEffect(() => {
    const el = box.current!;
    if (origin) {
      const r = el.getBoundingClientRect();
      el.style.transformOrigin = `${origin.x + origin.width / 2 - r.x}px ${origin.y + origin.height / 2 - r.y}px`;
    }
    stage.current!.focus();
  }, [origin]);

  useEffect(() => {
    const el = stage.current!;
    if (!loaded || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(size.w * dpr);
    el.height = Math.round(size.h * dpr);
    const g = el.getContext('2d')!;
    g.scale(dpr, dpr);
    g.imageSmoothingQuality = 'high';

    const area = loaded.paint(at, frame, words);
    const { face } = loaded;
    const still = loaded.stills[at];
    const h = Math.min(size.h - 48, ((size.w - 48) * face.height) / face.width);
    const s = h / face.height;
    const w = face.width * s;
    const x = (size.w - w) / 2;
    const y = (size.h - h) / 2;
    layout.current = { x, y, s, area };

    if (frame.fit) {
      g.drawImage(blurred(still, size.w, size.h), 0, 0, size.w, size.h);
      g.fillStyle = 'rgba(10,11,13,0.62)';
      g.fillRect(0, 0, size.w, size.h);
    } else {
      // what the card cuts off stays in sight, dimmed
      const r = framedRect(still.width, still.height, area, frame);
      g.globalAlpha = 0.34;
      g.drawImage(still, x + r.x * s, y + r.y * s, r.w * s, r.h * s);
      g.globalAlpha = 1;
    }

    const rounded = (): void => {
      g.beginPath();
      g.roundRect(x, y, w, h, 18);
    };
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.55)';
    g.shadowBlur = 40;
    g.shadowOffsetY = 16;
    rounded();
    g.fillStyle = '#000';
    g.fill();
    g.restore();
    g.save();
    rounded();
    g.clip();
    g.drawImage(face, x, y, w, h);
    if (!frame.fit) {
      g.fillStyle = 'rgba(255,255,255,0.22)';
      for (const i of [1, 2]) {
        g.fillRect(x + (area.x + (area.w * i) / 3) * s, y + area.y * s, 1, area.h * s);
        g.fillRect(x + area.x * s, y + (area.y + (area.h * i) / 3) * s, area.w * s, 1);
      }
    }
    g.restore();
    rounded();
    g.strokeStyle = '#e8a35c';
    g.lineWidth = 2;
    g.stroke();
  }, [loaded, size, frame, at, words]);

  /** Where the picture is in each direction, given room to move (in card pixels, negative when inside). */
  const room = (f: Framing): { x: number; y: number } => {
    const { area } = layout.current!;
    const r = framedRect(loaded!.stills[at].width, loaded!.stills[at].height, area, f);
    return { x: r.w - area.w, y: r.h - area.h };
  };

  /** Move the picture by card pixels; `free` lets it pass an edge with resistance, while held. */
  const moved = (from: Framing, dx: number, dy: number, free: boolean): Framing => {
    const space = room(from);
    const along = (at: number, by: number, more: number): number => {
      if (Math.abs(more) < 1) return at;
      const to = at - by / more;
      return free ? rubber(to) : clamp(to);
    };
    return { ...from, x: along(from.x, dx, space.x), y: along(from.y, dy, space.y) };
  };

  /** Zoom keeping the point under `px, py` (card pixels) where it is; the middle of the area if absent. */
  const zoomed = (from: Framing, to: number, px?: number, py?: number): Framing => {
    const { area } = layout.current!;
    const zoom = Math.min(MAX_ZOOM, Math.max(1, to));
    const { width, height } = loaded!.stills[at];
    const before = framedRect(width, height, area, from);
    const ax = px ?? area.x + area.w / 2;
    const ay = py ?? area.y + area.h / 2;
    const after = framedRect(width, height, area, { ...from, zoom });
    const place = (start: number, length: number, a: number, was: number, long: number, now: number, at: number): number => {
      if (Math.abs(length - now) < 1) return at;
      const left = a - ((a - was) / long) * now;
      return clamp((left - start) / (length - now));
    };
    return { ...from, zoom, x: place(area.x, area.w, ax, before.x, before.w, after.w, from.x), y: place(area.y, area.h, ay, before.y, before.h, after.h, from.y) };
  };

  const zoomBy = (factor: number, px?: number, py?: number): void => {
    if (loaded && layout.current) setFrame((f) => zoomed(f, f.zoom * factor, px, py));
  };

  const drag = useRef<{ id: number; x: number; y: number; from: Framing } | null>(null);
  const settle = (): void => {
    const from = live.current;
    const to = { ...from, x: clamp(from.x), y: clamp(from.y) };
    if (to.x === from.x && to.y === from.y) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setFrame(to);
    const start = performance.now();
    const step = (now: number): void => {
      const k = 1 - (1 - Math.min(1, (now - start) / 220)) ** 3;
      setFrame({ ...to, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });
      if (k < 1) settling.current = requestAnimationFrame(step);
    };
    settling.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(settling.current), []);

  // the wheel is bound by hand: React's listener cannot stop the page from taking it
  const wheel = useRef<(e: WheelEvent) => void>(() => undefined);
  wheel.current = (e) => {
    e.preventDefault();
    if (!loaded || !layout.current) return;
    const r = stage.current!.getBoundingClientRect();
    const { x, y, s, area } = layout.current;
    const inside = (v: number, lo: number, len: number): number => Math.min(lo + len, Math.max(lo, v));
    zoomBy(Math.exp(-e.deltaY * 0.0015), inside((e.clientX - r.x - x) / s, area.x, area.w), inside((e.clientY - r.y - y) / s, area.y, area.h));
  };
  useEffect(() => {
    const el = stage.current!;
    const fn = (e: WheelEvent): void => wheel.current(e);
    el.addEventListener('wheel', fn, { passive: false });
    return () => el.removeEventListener('wheel', fn);
  }, []);

  const done = (): void => onDone(frames.map((f) => ({ ...f, x: clamp(f.x), y: clamp(f.y) })));
  const show = (i: number): void => {
    if (i === at) return;
    // a picture still bouncing back from a drag lands before the other comes up
    cancelAnimationFrame(settling.current);
    drag.current = null;
    setFrame((f) => ({ ...f, x: clamp(f.x), y: clamp(f.y) }));
    setAt(i);
  };

  // modal: no shortcut of the app behind it may act (undo would change the card being edited)
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) return e.preventDefault();
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    } else if (e.key === '+' || e.key === '=') zoomBy(1.1);
    else if (e.key === '-') zoomBy(1 / 1.1);
    else if (e.target === stage.current && loaded && layout.current) {
      const step = (e.shiftKey ? 60 : 12) / 1;
      const by: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (by[e.key]) {
        e.preventDefault();
        setFrame((f) => moved(f, ...by[e.key], false));
      } else if (e.key === 'Enter') done();
    }
  };
  useEffect(() => {
    const fn = (e: KeyboardEvent): void => keys.current(e);
    window.addEventListener('keydown', fn, true);
    return () => window.removeEventListener('keydown', fn, true);
  }, []);

  const still = loaded?.stills[at];
  const name = targets[at].asset.replace(/^assets\//, '').replace(/-[0-9a-f]{8}(?=\.\w+$)/, '');
  return createPortal(
    <div className="modal imagemodal">
      <div className="box imageedit" ref={box} role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h3>{title}</h3>
          {targets.length > 1 && (
            <div className="pill" role="group" aria-label="Which picture">
              {targets.map((t, i) => (
                <button type="button" key={t.side ?? t.field} aria-pressed={i === at} onClick={() => show(i)}>
                  {t.side ?? t.name}
                </button>
              ))}
            </div>
          )}
          <small>
            {name}
            {still ? ` · ${still.width} × ${still.height}` : ''}
          </small>
          <button type="button" className="close" aria-label="Close" onClick={onCancel}>
            ✕
          </button>
        </header>
        <div className="imagestage">
          <canvas
            ref={stage}
            tabIndex={0}
            aria-label={`${about}. Drag or use the arrow keys to move it; plus and minus zoom.`}
            onPointerDown={(e) => {
              if (e.button !== 0 || !loaded) return;
              cancelAnimationFrame(settling.current);
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { ...frame, x: clamp(frame.x), y: clamp(frame.y) } };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId || !layout.current) return;
              const { s } = layout.current;
              setFrame(moved(d.from, (e.clientX - d.x) / s, (e.clientY - d.y) / s, true));
            }}
            onPointerUp={() => {
              if (!drag.current) return;
              drag.current = null;
              settle();
            }}
            onPointerCancel={() => {
              drag.current = null;
              settle();
            }}
          />
          <span className="chip">{failed ? 'This picture could not be read' : frame.fit ? 'Whole image' : 'Drag to move · scroll to zoom'}</span>
        </div>
        <footer>
          <div className="pill" role="group" aria-label="Fill or fit">
            <button type="button" aria-pressed={!frame.fit} onClick={() => setFrame((f) => ({ ...f, fit: false, zoom: 1, x: 0.5, y: 0.5 }))}>
              Fill
            </button>
            <button type="button" aria-pressed={frame.fit} onClick={() => setFrame((f) => ({ ...f, fit: true, zoom: 1, x: 0.5, y: 0.5 }))}>
              Fit
            </button>
          </div>
          <div className="zoom">
            <button type="button" aria-label="Zoom out" disabled={frame.zoom <= 1} onClick={() => zoomBy(1 / 1.15)}>
              −
            </button>
            <input
              type="range"
              aria-label="Zoom"
              min={100}
              max={MAX_ZOOM * 100}
              value={Math.round(frame.zoom * 100)}
              onChange={(e) => loaded && layout.current && setFrame((f) => zoomed(f, Number(e.target.value) / 100))}
            />
            <button type="button" aria-label="Zoom in" disabled={frame.zoom >= MAX_ZOOM} onClick={() => zoomBy(1.15)}>
              +
            </button>
            <small>{percent(frame.zoom)}</small>
          </div>
          <button type="button" role="switch" aria-checked={words} className="switch" onClick={() => setWords(!words)}>
            {toggle}
            <i />
          </button>
          <button type="button" className="reset" onClick={() => setFrame(UNFRAMED)}>
            Reset
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={done}>
            Done
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
