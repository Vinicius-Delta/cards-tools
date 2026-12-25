/** What is said about an agent's turn, over the preview, with the one or two things to do about it. */
import type { Project } from '../project/schema';
import type { AgentState } from './useAgent';

const cardNumber = (project: Project, id: string): number | null => {
  const i = project.cards.findIndex((c) => c.id === id);
  // the number the card shows in the video; a hidden card has none
  return i < 0 || project.cards[i].hidden ? null : project.cards.slice(0, i + 1).filter((c) => !c.hidden).length;
};

export function AgentBar({
  state,
  project,
  onTake,
  onResume,
  onUndo,
  onDismiss,
}: {
  state: AgentState;
  project: Project;
  onTake: () => void;
  onResume: () => void;
  onUndo: () => void;
  onDismiss: () => void;
}): React.JSX.Element | null {
  const { phase, agent, changed, count } = state;
  if (phase === 'free') return null;

  const number = changed ? cardNumber(project, changed.id) : null;
  const title =
    phase === 'editing' ? `${agent} is editing · view only` : phase === 'finished' ? `${agent} finished` : phase === 'stopped' ? `${agent} stopped responding` : 'You are editing now';
  const note =
    phase === 'editing'
      ? changed
        ? `Last change: ${number ? `card ${number}` : 'a hidden card'}${changed.title ? `, “${changed.title}”` : ''}`
        : 'Waiting for its first change'
      : phase === 'finished'
        ? count > 0
          ? `${count} ${count === 1 ? 'card' : 'cards'} changed. Saved.`
          : count < 0
            ? 'Project settings changed. Saved.'
            : 'Nothing changed.'
        : phase === 'stopped'
          ? 'You can edit again. What it already saved is here.'
          : `${agent} can’t change this project until you let it.`;

  return (
    <div className={`toast agentbar ${phase}`} role="status">
      {phase === 'editing' ? <span className="dot" aria-hidden="true" /> : null}
      <span className="words">
        <b>{title}</b>
        <small title={note}>{note}</small>
      </span>
      {phase === 'editing' ? (
        <button type="button" onClick={onTake}>
          Take over
        </button>
      ) : phase === 'taken' ? (
        <button type="button" onClick={onResume}>
          Let {agent} continue
        </button>
      ) : (
        <>
          {count ? (
            <button type="button" onClick={onUndo}>
              Undo all
            </button>
          ) : null}
          <button type="button" className="primary" onClick={onDismiss}>
            OK
          </button>
        </>
      )}
    </div>
  );
}
