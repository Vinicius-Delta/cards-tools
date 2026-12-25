import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * The panels the user can resize: the card list, the right panel and, in the video and GIF exports,
 * the strip under the preview. The strip is kept as how much bigger than usual its pictures are, so
 * that each kind of picture starts at its own height.
 */
export interface Sizes {
  left: number;
  right: number;
  grow: number;
}

type Kind = keyof Sizes;

const USUAL: Sizes = { left: 250, right: 340, grow: 0 };
const LIMITS: Record<Kind, [number, number]> = { left: [200, 420], right: [300, 520], grow: [-70, 150] };
/** What the preview always keeps. */
const PREVIEW = { w: 360, h: 240 };
const NAMES: Record<Kind, string> = { left: 'Resize the card list', right: 'Resize the right panel', grow: 'Resize the strip' };
const STORE = 'cards.panels';

const clamp = (v: number, [min, max]: [number, number]): number => Math.min(max, Math.max(min, v));

function load(): Sizes {
  const sizes = { ...USUAL };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Sizes>;
    for (const kind of Object.keys(sizes) as Kind[]) if (Number.isFinite(saved[kind])) sizes[kind] = clamp(saved[kind]!, LIMITS[kind]);
  } catch {
    // nothing saved that can be read
  }
  return sizes;
}

let sizes = load();
const listeners = new Set<() => void>();
const subscribe = (on: () => void): (() => void) => {
  listeners.add(on);
  return () => listeners.delete(on);
};

/** Changes a size on screen; `keep` also remembers it for next time. */
function set(kind: Kind, value: number, keep: boolean): void {
  sizes = { ...sizes, [kind]: value };
  if (keep) localStorage.setItem(STORE, JSON.stringify(sizes));
  listeners.forEach((on) => on());
}

/** The side widths a window this wide can show: the right panel gives way first, then the list. */
function fit(s: Sizes, width: number, list: boolean): Sizes {
  let { left, right } = s;
  const over = (): number => (list ? left : 0) + right + PREVIEW.w - width;
  if (over() > 0) right = Math.max(LIMITS.right[0], right - over());
  if (list && over() > 0) left = Math.max(LIMITS.left[0], left - over());
  return { ...s, left, right };
}

/** The sizes to lay the window out with. */
export function useSizes(list: boolean): Sizes {
  const kept = useSyncExternalStore(subscribe, () => sizes);
  const [width, setWidth] = useState(window.innerWidth);
  useEffect(() => {
    const resize = (): void => setWidth(window.innerWidth);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  return fit(kept, width, list);
}

/** The strip's picture height as it shows, over its usual one, and how much more there is room for. */
function stripNow(handle: HTMLElement): { value: number; max: number } {
  const strip = handle.parentElement!;
  const list = strip.querySelector('ul')!;
  const picture = list.querySelector<HTMLElement>('li > button')!;
  const value = picture.offsetHeight - parseFloat(getComputedStyle(list).getPropertyValue('--base'));
  const view = strip.parentElement!.querySelector<HTMLElement>(':scope > .stage:not([hidden]), :scope > .gifstage')!;
  return { value, max: Math.min(LIMITS.grow[1], value + Math.max(0, view.clientHeight - PREVIEW.h)) };
}

/** What a drag starts from, and how far the window lets it go. */
function starting(kind: Kind, handle: HTMLElement): { value: number; max: number } {
  if (kind === 'grow') return stripNow(handle);
  const list = !!document.querySelector('.app > aside.left:not([hidden])');
  const shown = fit(sizes, window.innerWidth, list);
  const other = kind === 'left' ? shown.right : list ? shown.left : 0;
  return { value: shown[kind], max: Math.max(LIMITS[kind][0], Math.min(LIMITS[kind][1], window.innerWidth - PREVIEW.w - other)) };
}

/**
 * The edge of a panel, to drag. A double click puts the usual size back; the arrow keys move it too.
 * Past the panel's own limit it gives a little, and springs back when let go.
 */
export function Sizer({ kind, hidden }: { kind: Kind; hidden?: boolean }): React.JSX.Element {
  const drag = useRef<{ from: number; value: number; max: number; kept: number; to: number | null } | null>(null);
  const [on, setOn] = useState(false);
  const across = kind === 'grow';
  /** Which way along the window makes the panel bigger. */
  const sign = kind === 'left' ? 1 : -1;
  const point = (e: React.PointerEvent): number => (across ? e.clientY : e.clientX);

  const settle = (): void => {
    const app = document.querySelector('.app');
    app?.classList.add('settling');
    window.setTimeout(() => app?.classList.remove('settling'), 200);
  };
  const end = (): void => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setOn(false);
    document.body.classList.remove('sizing-x', 'sizing-y');
    if (d.to === null) return;
    settle();
    // a drag that moved nothing keeps what was saved, which a small window may be showing less of
    if (Math.abs(d.to - d.value) < 3) set(kind, d.kept, false);
    else set(kind, d.to, true);
  };
  // the handle can go away mid-drag, when the panel does
  useEffect(() => () => document.body.classList.remove('sizing-x', 'sizing-y'), []);

  return (
    <div
      className={`sizer ${across ? 'y' : 'x'} ${kind}${on ? ' on' : ''}`}
      role="separator"
      aria-orientation={across ? 'horizontal' : 'vertical'}
      aria-label={NAMES[kind]}
      tabIndex={0}
      hidden={hidden}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { from: point(e), ...starting(kind, e.currentTarget), kept: sizes[kind], to: null };
        setOn(true);
        document.body.classList.add(across ? 'sizing-y' : 'sizing-x');
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const moved = point(e) - d.from;
        if (d.to === null && Math.abs(moved) < 3) return;
        const wanted = d.value + sign * moved;
        const [min] = LIMITS[kind];
        d.to = Math.round(Math.max(min, Math.min(d.max, wanted)));
        // it only gives at the panel's own limits, never into the preview's room
        const past = wanted < min ? wanted - min : d.max === LIMITS[kind][1] && wanted > d.max ? wanted - d.max : 0;
        set(kind, d.to + Math.sign(past) * Math.min(8, Math.abs(past) / 5), false);
      }}
      onPointerUp={end}
      onLostPointerCapture={end}
      onDoubleClick={() => {
        settle();
        set(kind, USUAL[kind], true);
      }}
      onKeyDown={(e) => {
        const step = e.key === (across ? 'ArrowUp' : 'ArrowRight') ? 1 : e.key === (across ? 'ArrowDown' : 'ArrowLeft') ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        const now = starting(kind, e.currentTarget);
        // up and right move the edge that way, whichever side the panel is on
        const by = across ? step : sign * step;
        set(kind, Math.max(LIMITS[kind][0], Math.min(now.max, now.value + by * 10)), true);
      }}
    />
  );
}
