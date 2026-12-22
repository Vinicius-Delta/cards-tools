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

  return { value: h.present, canUndo: h.past.length > 0, canRedo: h.future.length > 0, edit, replace, undo, redo };
}
