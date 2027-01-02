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
  return (
    <Loading
      on={drawing !== null}
      label="Drawing cards"
      done={drawing?.done}
      total={drawing?.total}
      style={drawing ? { left: canvas.offsetLeft, top: canvas.offsetTop, width: canvas.offsetWidth, height: canvas.offsetHeight } : undefined}
    />
  );
}

/** The same words over any picture on its way; `style` says where, the whole of its box otherwise. */
export function Loading({ on, label, done, total, style }: { on: boolean; label: string; done?: number; total?: number; style?: React.CSSProperties }): React.JSX.Element | null {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return;
    const wait = window.setTimeout(() => setLate(true), PATIENCE);
    return () => {
      window.clearTimeout(wait);
      setLate(false);
    };
  }, [on]);
  if (!on || !late) return null;
  return (
    <div className="drawing" style={style ?? { inset: 0 }}>
      <div className="note" role="status">
        <span className="spin" aria-hidden="true" />
        <span>{label}</span>
        {total ? (
          <>
            <span className="count" aria-hidden="true">
              {done} of {total}
            </span>
            <span className="bar" aria-hidden="true">
              <i style={{ transform: `scaleX(${(done ?? 0) / total})` }} />
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}
