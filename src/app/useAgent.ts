/**
 * The app's part of an agent's turn: save what the user typed and step back, show each change as it
 * lands, and give the project back when the agent is done, goes quiet or is told to stop.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project } from '../project/schema';
import type { AgentEvent } from '../renderer/api';

export interface AgentState {
  phase: AgentEvent['status'];
  /** Who, as said to the user. */
  agent: string;
  changed?: AgentEvent['changed'];
  /** How many cards are new, gone or different since the turn began; -1: only the project's own settings. */
  count: number;
}

const FREE: AgentState = { phase: 'free', agent: 'Claude', count: 0 };

interface Turn {
  token: string;
  revision?: string;
  before: Project;
}

/** Cards added, removed or changed; -1 when only something else of the project is different. */
function changes(a: Project, b: Project): number {
  const was = new Map(a.cards.map((c) => [c.id, JSON.stringify(c)]));
  let n = 0;
  for (const c of b.cards) {
    if (was.get(c.id) !== JSON.stringify(c)) n++;
    was.delete(c.id);
  }
  n += was.size;
  if (n) return n;
  return JSON.stringify(a) === JSON.stringify(b) ? 0 : -1;
}

export function useAgent({
  dir,
  current,
  save,
  reload,
  settle,
}: {
  dir: string | null;
  /** The project on screen. */
  current: () => Project;
  /** Writes what is not on disk yet; false when that failed. */
  save: () => Promise<boolean>;
  /** Shows the project as it is on disk, and returns it. */
  reload: () => Promise<Project | null>;
  /** Makes what changed since `before` one step to undo. */
  settle: (before: Project) => void;
}): { state: AgentState; locked: boolean; take: () => void; resume: () => void; dismiss: () => void; undoAll: () => Project | null } {
  const [state, setState] = useState<AgentState>(FREE);
  const turn = useRef<Turn | null>(null);
  /** The state before the last turn, for "Undo all". */
  const before = useRef<Project | null>(null);
  const app = useRef({ current, save, reload, settle });
  app.current = { current, save, reload, settle };

  useEffect(() => {
    if (!window.api) return;
    turn.current = null;
    before.current = null;
    setState(FREE);
    let gone = false;
    // one at a time, in the order they came
    let queue = Promise.resolve();
    const handle = async (ev: AgentEvent): Promise<void> => {
      if (gone || ev.project !== dir) return;
      const agent = ev.agent || 'Claude';
      if (ev.status === 'editing' && ev.token) {
        if (turn.current?.token !== ev.token) {
          const ok = await app.current.save();
          if (gone) return;
          turn.current = { token: ev.token, revision: ev.revision, before: app.current.current() };
          before.current = null;
          setState({ phase: 'editing', agent, changed: ev.changed, count: 0 });
          await window.api.ackAgent(ev.token, ok);
          return;
        }
        if (ev.revision === turn.current.revision) return;
        const now = await app.current.reload();
        if (gone || !now || !turn.current) return;
        turn.current.revision = ev.revision;
        setState({ phase: 'editing', agent, changed: ev.changed, count: changes(turn.current.before, now) });
        return;
      }
      const ended = turn.current;
      if (ev.status === 'finished' || ev.status === 'stopped' || ev.status === 'taken') {
        turn.current = null;
        let count = 0;
        if (ended) {
          // its last write may have come with its goodbye
          const now = (await app.current.reload()) ?? app.current.current();
          if (gone) return;
          count = changes(ended.before, now);
          if (count) {
            app.current.settle(ended.before);
            before.current = ended.before;
          }
        }
        setState((s) => ({ phase: ev.status, agent: ended ? s.agent : agent, count }));
        return;
      }
      // free: after "Let Claude continue", or with nothing going on
      if (!ended) setState((s) => (s.phase === 'taken' ? FREE : s));
    };
    const stop = window.api.onAgent((ev) => {
      queue = queue.then(() => handle(ev)).catch((err: unknown) => console.error(err));
    });
    void window.api.watchAgent(dir);
    return () => {
      gone = true;
      stop();
    };
  }, [dir]);

  return {
    state,
    locked: state.phase === 'editing',
    take: useCallback(() => void window.api.takeOverAgent(), []),
    resume: useCallback(() => {
      setState(FREE);
      void window.api.resumeAgent();
    }, []),
    dismiss: useCallback(() => setState(FREE), []),
    undoAll: useCallback(() => {
      const was = before.current;
      before.current = null;
      setState(FREE);
      return was;
    }, []),
  };
}
