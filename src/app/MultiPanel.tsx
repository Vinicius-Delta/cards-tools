/** The Content panel while several cards are selected: what can be done with all of them. */
import { GRID_MAX, GRID_MIN } from '../cards/grid';
import { canMerge, shownCards, type Project, type ProjectCard } from '../project/schema';
import { CopyIcon, CutIcon, EyeIcon, GridIcon, TrashIcon } from './icons';
import { numbersText } from './selection';
import { CardColors } from './ThemeColors';

const MAC = navigator.platform.startsWith('Mac');
const MOD = MAC ? '⌘' : 'Ctrl+';

export interface GroupActions {
  /** Puts a grid card after them that shows them. */
  merge: (ids: string[]) => void;
  duplicate: (ids: string[]) => void;
  copy: (ids: string[]) => void;
  cut: (ids: string[]) => void;
  /** Hides them all, or shows them all when none is in the video. */
  toggleHidden: (ids: string[]) => void;
  paint: (ids: string[], palette: string) => void;
  remove: (ids: string[]) => void;
}

/** The color they all have, or none. */
export const sharedColor = (cards: ProjectCard[]): string => (cards.every((c) => c.palette === cards[0]?.palette) ? (cards[0]?.palette ?? '') : '');

/** The number each card shows in the video; hidden cards have none. */
export const cardNumber = (project: Project, id: string): number | null => {
  const at = shownCards(project).findIndex((c) => c.id === id);
  return at < 0 ? null : at + 1;
};

export function MultiPanel({ project, ids, inPlayer, actions }: { project: Project; ids: string[]; /** The card shown in the player, when there is a player. */ inPlayer: string | null; actions: GroupActions }): React.JSX.Element {
  const cards = project.cards.filter((c) => ids.includes(c.id));
  const numbers = cards.map((c) => cardNumber(project, c.id)).filter((n) => n !== null);
  const hidden = cards.length - numbers.length;
  const which = !numbers.length ? 'All hidden from the video.' : `${numbers.length > 1 ? 'Cards' : 'Card'} ${numbersText(numbers)}${hidden ? `, plus ${hidden} hidden` : ''}.`;
  const playing = inPlayer ? cardNumber(project, inPlayer) : null;
  const color = sharedColor(cards);
  const row = (icon: React.ReactNode, label: string, keys: string, action: () => void, className = ''): React.JSX.Element => (
    <button type="button" className={className} onClick={action}>
      {icon}
      <span>{label}</span>
      {keys ? <kbd>{keys}</kbd> : null}
    </button>
  );
  return (
    <div className="inspector-body multipanel">
      <h3>{cards.length} cards selected</h3>
      <p>
        {which}
        {playing ? ` Card ${playing} is in the player.` : ''}
      </p>
      <hr />
      <h4>Color</h4>
      <CardColors project={project} chosen={color} onPick={(name) => actions.paint(ids, name)} />
      {color ? null : <p>Their colors differ, so none is marked.</p>}
      <hr />
      <div className="groupactions">
        <button type="button" className="merge" disabled={!canMerge(cards)} onClick={() => actions.merge(ids)}>
          <GridIcon />
          <span>Merge into grid card</span>
          <kbd>{MOD}G</kbd>
        </button>
        <p className="mergehint">
          {canMerge(cards)
            ? `A new card linked to these ${cards.length}. They stay in the deck.`
            : cards.some((c) => c.type === 'grid')
              ? 'A grid card cannot go inside another.'
              : `Pick ${GRID_MIN} to ${GRID_MAX} cards to merge.`}
        </p>
        {row(<CopyIcon />, 'Duplicate', `${MOD}D`, () => actions.duplicate(ids))}
        {row(<CopyIcon />, 'Copy', `${MOD}C`, () => actions.copy(ids))}
        {row(<CutIcon />, 'Cut', `${MOD}X`, () => actions.cut(ids))}
        {row(<EyeIcon off={!!numbers.length} />, numbers.length ? 'Hide from video' : 'Show in video', '', () => actions.toggleHidden(ids))}
        {row(<TrashIcon />, `Delete ${cards.length} cards`, MAC ? '⌫' : 'Del', () => actions.remove(ids), 'danger')}
      </div>
      <p>
        Drag any selected card to move all {cards.length}.
        <br />
        Esc goes back to one card.
      </p>
    </div>
  );
}
