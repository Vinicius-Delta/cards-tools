import { useCallback, useRef, useState } from 'react';

interface Hist<T> {
  past: T[];
  present: T;
  future: T[];
}

const COALESCE_MS = 900;
const MAX_UNDO = 200;

/**
 * Immutable state with undo/redo. Consecutive edits that share a `coalesceKey` within a short time
 * (typing in one input) become a single undo step. `replace` resets the history (open / new).
 */
export function useHistory<T>(initial: T | (() => T)) {
  const [h, setH] = useState<Hist<T>>(() => ({ past: [], present: typeof initial === 'function' ? (initial as () => T)() : initial, future: [] }));
  const last = useRef<{ key: string; at: number } | null>(null);

  const edit = useCallback((produce: (draft: T) => void, coalesceKey?: string) => {
    setH((cur) => {
      const draft = structuredClone(cur.present);
      produce(draft);
      const now = Date.now();
      const merge = !!coalesceKey && last.current?.key === coalesceKey && now - last.current.at < COALESCE_MS;
      last.current = coalesceKey ? { key: coalesceKey, at: now } : null;
      return {
        past: merge ? cur.past : [...cur.past, cur.present].slice(-MAX_UNDO),
        present: draft,
        future: [],
      };
    });
  }, []);

  const replace = useCallback((next: T) => {
    last.current = null;
    setH({ past: [], present: next, future: [] });
  }, []);

  const undo = useCallback(() => {
    last.current = null;
    setH((cur) =>
      cur.past.length
        ? { past: cur.past.slice(0, -1), present: cur.past[cur.past.length - 1], future: [cur.present, ...cur.future] }
        : cur,
    );
  }, []);

  const redo = useCallback(() => {
    last.current = null;
    setH((cur) =>
      cur.future.length
        ? { past: [...cur.past, cur.present], present: cur.future[0], future: cur.future.slice(1) }
        : cur,
    );
  }, []);

  /** Goes back to `before`, forgetting every step taken since (Esc in a field that edits as you type). */
  const restore = useCallback((before: T) => {
    last.current = null;
    setH((cur) => {
      const at = cur.past.lastIndexOf(before);
      return at < 0 ? cur : { past: cur.past.slice(0, at), present: before, future: [] };
    });
  }, []);

  /** A state that came from outside (an agent editing the file): shown, and no step of its own yet. */
  const outside = useCallback((next: T) => {
    last.current = null;
    setH((cur) => ({ past: cur.past, present: next, future: [] }));
  }, []);

  /** Makes all that came from outside since `before` one step, so that undo goes back to it. */
  const settle = useCallback((before: T) => {
    last.current = null;
    setH((cur) => (cur.present === before ? cur : { past: [...cur.past.filter((s) => s !== before), before].slice(-MAX_UNDO), present: cur.present, future: [] }));
  }, []);

  return { value: h.present, canUndo: h.past.length > 0, canRedo: h.future.length > 0, edit, replace, undo, redo, restore, outside, settle };
}
