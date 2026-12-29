/**
 * How the deck's list and grid move: a new card opens its gap and slides in, a deleted one slides out
 * and the gap closes, and cards that change places travel there. With reduced motion, only fades.
 */
import { useLayoutEffect, useRef } from 'react';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const TINT = 'rgba(232, 164, 94, 0.28)';
const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Spots = Map<string, { x: number; y: number }>;

/** A list row arriving: the gap opens, it slides in from the left, and keeps a tint for a moment. */
function arrive(row: HTMLElement): void {
  if (still()) {
    row.animate({ opacity: [0, 1] }, { duration: 180, easing: 'ease-out' });
    return;
  }
  const [item, eye] = row.children as unknown as HTMLElement[];
  row.style.overflow = 'hidden';
  const open = row.animate({ height: ['0px', `${row.offsetHeight}px`] }, { duration: 200, easing: EASE });
  open.onfinish = open.oncancel = () => (row.style.overflow = '');
  item?.animate({ transform: ['translateX(-100%)', 'none'], opacity: [0, 1] }, { duration: 260, delay: 60, easing: EASE, fill: 'backwards' });
  eye?.animate({ opacity: [0, 1] }, { duration: 160, delay: 220, fill: 'backwards' });
  // no last frame: it ends on whatever the row's own colour is
  item?.animate([{ backgroundColor: TINT }, { backgroundColor: TINT, offset: 0.45 }], { duration: 900 });
}

/** Plays a card out of the list; resolves when the caller may take it off the deck. */
export async function leaveList(id: string): Promise<void> {
  const row = document.querySelector<HTMLElement>(`.cards [data-flip="${CSS.escape(id)}"]`);
  // the list is off screen while the grid is up: nothing to play
  if (!row?.offsetParent) return;
  let last: Animation;
  if (still()) last = row.animate({ opacity: [1, 0] }, { duration: 180, fill: 'forwards' });
  else {
    row.style.overflow = 'hidden';
    for (const el of row.children) el.animate({ transform: ['none', 'translateX(-100%)'], opacity: [1, 0] }, { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
    last = row.animate({ height: [`${row.offsetHeight}px`, '0px'] }, { duration: 200, delay: 140, easing: EASE, fill: 'forwards' });
  }
  // a window out of sight may never finish an animation: the card is deleted all the same
  await Promise.race([last.finished.catch(() => undefined), new Promise((done) => setTimeout(done, 600))]);
}

export interface Flip {
  /** Where each item is drawn now, ahead of a change of order: it travels from there. */
  from: (spots: Spots, dropped?: string) => void;
}

/**
 * The children of `box` marked `data-flip` travel to their new places when `order` changes. `list`:
 * new ones arrive as rows; otherwise (the grid) the others close up when one goes.
 * `box` is the items' offset parent.
 */
export function useFlip(box: React.RefObject<HTMLElement | null>, order: string, list: boolean): Flip {
  const last = useRef<{ order: string; spots: Spots } | null>(null);
  const given = useRef<{ spots: Spots; dropped?: string } | null>(null);
  useLayoutEffect(() => {
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])];
    const spots: Spots = new Map(items.map((el) => [el.dataset.flip!, { x: el.offsetLeft, y: el.offsetTop }]));
    const before = last.current;
    // mid-drag the items are moved aside: those are not places to travel from
    if (before?.order === order && box.current?.classList.contains('dragging')) return;
    last.current = { order, spots };
    if (!before || before.order === order) return;
    const held = given.current;
    given.current = null;
    const added = items.filter((el) => !before.spots.has(el.dataset.flip!));
    const removed = [...before.spots.keys()].filter((id) => !spots.has(id)).length;
    if (added.length) {
      // another project replaces cards rather than adding them: nothing arrives then
      if (list && !removed && added.length <= 6) added.forEach(arrive);
      return;
    }
    // in the list a deleted card has already closed its own gap
    if ((removed && list) || still()) return;
    for (const el of items) {
      const id = el.dataset.flip!;
      const was = (held?.spots ?? before.spots).get(id);
      const is = spots.get(id)!;
      if (!was) continue;
      const off = `translate(${was.x - is.x}px, ${was.y - is.y}px)`;
      if (held?.dropped === id) {
        // let go: it lands a little small and comes back to size
        el.style.zIndex = '5';
        const land = el.animate([{ transform: `${off} scale(1.04)`, boxShadow: '0 14px 34px rgba(0, 0, 0, 0.55)' }, { transform: 'scale(0.975)', offset: 0.6 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
        land.onfinish = land.oncancel = () => (el.style.zIndex = '');
      } else if (was.x !== is.x || was.y !== is.y) {
        el.animate({ transform: [off, 'none'] }, { duration: 260, easing: EASE });
      }
    }
  });
  return useRef<Flip>({ from: (spots, dropped) => (given.current = { spots, dropped }) }).current;
}

/** The nearest ancestor that scrolls up and down. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}

/**
 * Drag to reorder: the picked item lifts and follows the pointer, the others move aside, and the
 * order changes when it is let go. Spread the returned handler on each item marked `data-drag`.
 * `axis: 'y'` keeps a list's item in its column.
 *
 * Several move at once when `group` names them: the others fold into the one held, which carries
 * their count, and a dashed gap shows where they would land. `to` then counts among the cards that
 * stay, so that all of them go in together at that place.
 */
export function useReorderDrag(
  box: React.RefObject<HTMLElement | null>,
  flip: Flip,
  axis: 'y' | 'both',
  move: (id: string, to: number) => void,
  { group, onDrag }: { group?: (id: string) => string[]; /** A group is on its way: how many, and the card they would follow. */ onDrag?: (state: { count: number; after: string | null } | null) => void } = {},
): (e: React.PointerEvent<HTMLElement>) => void {
  const latest = useRef(move);
  latest.current = move;
  const told = useRef(onDrag);
  told.current = onDrag;
  return (e) => {
    const el = e.currentTarget;
    // with a key held the click picks cards, and nothing is dragged
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || (e.target as HTMLElement).closest('.eye')) return;
    const id = el.dataset.drag!;
    const pointer = e.pointerId;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let x = x0;
    let y = y0;
    let drag: { items: HTMLElement[]; rects: DOMRect[]; from: number; to: number; scroll: HTMLElement | null; top: number; frame: number; bx: number; by: number; others: HTMLElement[]; gap: HTMLElement | null; home: DOMRect; said: number } | null = null;

    const follow = (): void => {
      const d = drag!;
      const dx = axis === 'y' ? 0 : x - x0 + d.bx;
      const dy = y - y0 + d.by + (d.scroll ? d.scroll.scrollTop - d.top : 0);
      const mine = d.rects[d.from];
      let near = Infinity;
      d.rects.forEach((r, i) => {
        const far = Math.hypot(r.x + r.width / 2 - (mine.x + mine.width / 2 + dx), r.y + r.height / 2 - (mine.y + mine.height / 2 + dy));
        if (far < near) {
          near = far;
          d.to = i;
        }
      });
      el.style.transform = `translate(${dx}px, ${dy}px) scale(1.04)`;
      d.items.forEach((item, i) => {
        if (i === d.from) return;
        const j = d.to > d.from && i > d.from && i <= d.to ? i - 1 : d.to < d.from && i >= d.to && i < d.from ? i + 1 : i;
        item.style.transform = j === i ? '' : `translate(${d.rects[j].x - d.rects[i].x}px, ${d.rects[j].y - d.rects[i].y}px)`;
      });
      if (!d.gap) return;
      const slot = d.rects[d.to];
      d.gap.style.transform = `translate(${slot.x - d.home.x}px, ${slot.y - d.home.y}px)`;
      if (d.said === d.to) return;
      d.said = d.to;
      const rest = d.items.filter((i) => i !== el);
      told.current?.({ count: d.others.length + 1, after: rest[d.to - 1]?.dataset.drag ?? null });
    };
    // near the top or bottom edge, the list scrolls on
    const edge = (): void => {
      const d = drag!;
      if (d.scroll) {
        const r = d.scroll.getBoundingClientRect();
        const step = y < r.top + 36 ? -8 : y > r.bottom - 36 ? 8 : 0;
        if (step) {
          const was = d.scroll.scrollTop;
          d.scroll.scrollTop += step;
          if (d.scroll.scrollTop !== was) follow();
        }
      }
      d.frame = requestAnimationFrame(edge);
    };
    const start = (): void => {
      const all = [...(box.current?.querySelectorAll<HTMLElement>('[data-drag]') ?? [])];
      const ids = group?.(id) ?? [id];
      const others = all.filter((i) => i !== el && ids.includes(i.dataset.drag!));
      const held = el.getBoundingClientRect();
      for (const other of others) other.style.display = 'none';
      const items = all.filter((i) => !others.includes(i));
      const scroll = scroller(el);
      const rects = items.map((i) => i.getBoundingClientRect());
      const mine = rects[items.indexOf(el)];
      let gap: HTMLElement | null = null;
      if (others.length) {
        el.classList.add('stacked');
        el.dataset.count = String(others.length + 1);
        // the size of the card's picture: in the grid its name is below it
        const face = el.parentElement?.tagName === 'UL' ? el.querySelector('button') : null;
        gap = document.createElement('div');
        gap.className = 'dropgap';
        gap.style.width = `${el.offsetWidth}px`;
        gap.style.height = `${(face ?? el).offsetHeight}px`;
        box.current!.appendChild(gap);
      }
      // the list may have closed up around it: it stays under the pointer all the same
      drag = { items, rects, from: items.indexOf(el), to: items.indexOf(el), scroll, top: scroll?.scrollTop ?? 0, frame: 0, bx: held.x - mine.x, by: held.y - mine.y, others, gap, home: box.current!.getBoundingClientRect(), said: -1 };
      box.current?.classList.add('dragging');
      el.classList.add('lifted');
      drag.frame = requestAnimationFrame(edge);
    };
    const onMove = (ev: PointerEvent): void => {
      if (ev.pointerId !== pointer) return;
      x = ev.clientX;
      y = ev.clientY;
      if (!drag) {
        if (Math.hypot(x - x0, y - y0) < 5) return;
        start();
      }
      follow();
    };
    const end = (drop: boolean): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      const d = drag;
      if (!d) return;
      drag = null;
      cancelAnimationFrame(d.frame);
      // the click that follows a drag picks nothing
      const swallow = (ev: Event): void => ev.stopPropagation();
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true));
      const home = box.current!.getBoundingClientRect();
      const inside = x > home.left - 40 && x < home.right + 40 && y > home.top - 40 && y < home.bottom + 40;
      const moves = drop && inside && (d.to !== d.from || d.others.length > 0) && el.isConnected;
      // where everything is drawn right now, from the middle of each so that the lift does not count
      const spots = new Map(
        d.items.map((item) => {
          const r = item.getBoundingClientRect();
          return [item.dataset.flip!, { x: r.x + r.width / 2 - item.offsetWidth / 2 - home.x, y: r.y + r.height / 2 - item.offsetHeight / 2 - home.y }];
        }),
      );
      el.classList.remove('lifted', 'stacked');
      delete el.dataset.count;
      d.gap?.remove();
      for (const other of d.others) {
        // they come out from under the one that was held
        spots.set(other.dataset.flip!, spots.get(el.dataset.flip!)!);
        other.style.display = '';
      }
      if (d.others.length) told.current?.(null);
      if (moves) {
        box.current!.classList.remove('dragging');
        for (const item of d.items) item.style.transform = '';
        flip.from(spots, el.dataset.flip);
        latest.current(id, d.to);
      } else {
        // back where it came from
        for (const item of d.items) item.style.transform = '';
        setTimeout(() => box.current?.classList.remove('dragging'), 260);
      }
    };
    // where it is let go is what counts, whatever the last move said
    const up = (ev: PointerEvent): void => {
      if (ev.pointerId !== pointer) return;
      x = ev.clientX;
      y = ev.clientY;
      if (drag) follow();
      end(true);
    };
    const cancel = (): void => end(false);
    const key = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape' || !drag) return;
      ev.stopPropagation();
      end(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
  };
}
