/**
 * Says that the preview is still drawing, when a picture takes long enough to be noticed. The
 * picture before it stays on screen under the words, and the rest of the window goes on answering.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Preview } from './preview';

/** A wait shorter than this, in ms, is not worth a word. */
const PATIENCE = 300;

export function DrawingNotice({ preview, canvas }: { preview: Preview; canvas: HTMLCanvasElement }): React.JSX.Element | null {
  const drawing = useSyncExternalStore(preview.watchDrawing, () => preview.drawing);
  const on = drawing !== null;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return;
    const wait = window.setTimeout(() => setLate(true), PATIENCE);
    return () => {
      window.clearTimeout(wait);
      setLate(false);
    };
  }, [on]);
  if (!drawing || !late) return null;
  const { done, total } = drawing;
  return (
    <div className="drawing" style={{ left: canvas.offsetLeft, top: canvas.offsetTop, width: canvas.offsetWidth, height: canvas.offsetHeight }}>
      <div className="note" role="status">
        <span className="spin" aria-hidden="true" />
        <span>Drawing cards</span>
        <span className="count" aria-hidden="true">
          {done} of {total}
        </span>
        <span className="bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${total ? done / total : 0})` }} />
        </span>
      </div>
    </div>
  );
}
