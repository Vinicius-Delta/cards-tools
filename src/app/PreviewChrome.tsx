/**
 * The header and footer on the preview can be pointed at: an outline says so, a click goes to the
 * field, and the words whose field has the keyboard stay outlined while they are typed.
 */
import { useEffect, useRef, useState } from 'react';
import type { Box, ChromeSpot } from '../engine/types';
import type { ChromeKey } from './limits';
import type { Preview } from './preview';

type Part = 'header' | 'footer';

interface Mark {
  part: Part;
  typing: boolean;
  /** Pixels in the stage. */
  box: Box;
}

const partOf = (key: ChromeKey): Part => (key === 'footer' ? 'footer' : 'header');
/** Room around the words, in CSS pixels: for the outline, and for the pointer. */
const ROOM = 5;

/** The header's two parts as one box; a footer by itself. */
function around(spots: ChromeSpot[]): Box {
  const x = Math.min(...spots.map((s) => s.x));
  const y = Math.min(...spots.map((s) => s.y));
  return { x, y, w: Math.max(...spots.map((s) => s.x + s.w)) - x, h: Math.max(...spots.map((s) => s.y + s.h)) - y };
}

export function PreviewChrome({
  preview,
  canvas,
  editing,
  off,
  onPick,
}: {
  preview: Preview;
  canvas: HTMLCanvasElement;
  editing: ChromeKey | null;
  /** Something else has the stage. */
  off: boolean;
  onPick: (key: ChromeKey) => void;
}): React.JSX.Element {
  const [marks, setMarks] = useState<Mark[]>([]);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [inside, setInside] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    if (off) return;
    /** The spot under a point of the window, and the footer's own box if that is the part. */
    const under = (at: { x: number; y: number }): ChromeSpot | null => {
      const r = canvas.getBoundingClientRect();
      const px = at.x - r.x;
      const py = at.y - r.y;
      return (
        preview
          .chromeAt()
          .find((s) => px >= s.x * r.width - ROOM && px <= (s.x + s.w) * r.width + ROOM && py >= s.y * r.height - ROOM && py <= (s.y + s.h) * r.height + ROOM) ?? null
      );
    };
    const move = (e: PointerEvent): void => {
      pointer.current = { x: e.clientX, y: e.clientY };
      setInside(true);
      if (!e.buttons && under(pointer.current)) canvas.style.cursor = 'pointer';
    };
    const leave = (): void => {
      pointer.current = null;
      setInside(false);
    };
    const down = (e: PointerEvent): void => {
      // a before and after's divider, under the same pointer, comes first
      if (e.button !== 0 || e.defaultPrevented) return;
      const spot = under({ x: e.clientX, y: e.clientY });
      if (!spot) return;
      // the focus that follows goes to the field, not to the canvas
      e.preventDefault();
      preview.pause();
      pick.current(spot.key);
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('pointerdown', down);
    return () => {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('pointerdown', down);
    };
  }, [preview, canvas, off]);

  // the words move with the video: while something is pointed at or typed in, follow them
  const active = !off && (inside || !!editing);
  useEffect(() => {
    if (!active) {
      setMarks([]);
      return;
    }
    let raf = 0;
    let last = '';
    const follow = (): void => {
      raf = requestAnimationFrame(follow);
      const spots = preview.chromeAt();
      const r = canvas.getBoundingClientRect();
      const px = pointer.current ? pointer.current.x - r.x : NaN;
      const py = pointer.current ? pointer.current.y - r.y : NaN;
      const hit = spots.find((s) => px >= s.x * r.width - ROOM && px <= (s.x + s.w) * r.width + ROOM && py >= s.y * r.height - ROOM && py <= (s.y + s.h) * r.height + ROOM);
      const mark = (part: Part, of: ChromeSpot[], typing: boolean): Mark => {
        const b = around(of);
        return {
          part,
          typing,
          box: { x: canvas.offsetLeft + b.x * canvas.offsetWidth - ROOM, y: canvas.offsetTop + b.y * canvas.offsetHeight - ROOM, w: b.w * canvas.offsetWidth + 2 * ROOM, h: b.h * canvas.offsetHeight + 2 * ROOM },
        };
      };
      const header = spots.filter((s) => s.key !== 'footer');
      const next: Mark[] = [];
      if (editing) {
        // the front card's footer, or the header
        const of = editing === 'footer' ? spots.filter((s) => s.key === 'footer').slice(0, 1) : header;
        if (of.length) next.push(mark(partOf(editing), of, true));
      }
      if (hit && !(editing && partOf(editing) === partOf(hit.key))) next.push(mark(partOf(hit.key), hit.key === 'footer' ? [hit] : header, false));
      const key = JSON.stringify(next);
      if (key === last) return;
      last = key;
      setMarks(next);
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, [active, editing, preview, canvas]);

  return (
    <>
      {marks.map((m) => (
        <span key={`${m.part}${m.typing}`} className={`chromemark ${m.typing ? 'typing' : ''}`} style={{ left: m.box.x, top: m.box.y, width: m.box.w, height: m.box.h }} aria-hidden="true">
          {m.typing ? null : <i>Edit {m.part}</i>}
        </span>
      ))}
    </>
  );
}
