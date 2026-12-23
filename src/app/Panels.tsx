import { useContext, useState } from 'react';
import { getCardType } from '../cards';
import type { Project, ProjectCard } from '../project/schema';
import { AddCard } from './AddCard';
import { FieldContext } from './Fields';
import { letterOf } from './ThemeColors';
import { useDeckThumbs } from './thumbs';

export type Selection = { kind: 'intro' } | { kind: 'outro' } | { kind: 'card'; id: string };
export type Edit = (produce: (draft: Project) => void, coalesceKey?: string) => void;

/** One-line description of a card for the list. */
function cardSummary(c: ProjectCard): string {
  const d = c.data;
  const pick = (k: string): string => (typeof d[k] === 'string' ? (d[k] as string) : '');
  return pick('title') || pick('name') || getCardType(c.type).label;
}

// ---- left: deck name, header, cards ----------------------------------------------------------------
export function DeckList({
  project,
  selection,
  onSelect,
  edit,
  addCard,
}: {
  project: Project;
  selection: Selection;
  onSelect: (s: Selection) => void;
  edit: Edit;
  addCard: (typeId: string, palette: string) => void;
}): React.JSX.Element {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const thumbs = useDeckThumbs(project, useContext(FieldContext).urlOf);
  const selected = selection.kind === 'card' ? project.cards.findIndex((c) => c.id === selection.id) : -1;
  const addAt = selected >= 0 ? selected + 1 : selection.kind === 'intro' ? 0 : project.cards.length;
  const drop = (targetId: string): void => {
    if (!dragId || dragId === targetId) return;
    edit((d) => {
      const from = d.cards.findIndex((c) => c.id === dragId);
      const to = d.cards.findIndex((c) => c.id === targetId);
      if (from < 0 || to < 0) return;
      const [moved] = d.cards.splice(from, 1);
      d.cards.splice(to, 0, moved);
    });
  };
  return (
    <div className="decklist">
      <div className="deckfields">
        <label>
          <span>Deck name</span>
          <input type="text" className="deckname" value={project.name} onChange={(e) => edit((d) => (d.name = e.target.value), 'name')} />
        </label>
        <div role="group" aria-label="Video header">
          <span>Video header</span>
          <div className="headerfields">
            <input type="text" aria-label="Header name" value={project.header.brand} onChange={(e) => edit((d) => (d.header.brand = e.target.value), 'brand')} />
            <input type="text" aria-label="Header suffix" value={project.header.suffix} onChange={(e) => edit((d) => (d.header.suffix = e.target.value), 'suffix')} />
          </div>
        </div>
      </div>
      <div className="section">Cards ({project.cards.length})</div>
      <div className="cards">
        <BookendItem
          label="Opening"
          text={project.intro.headline}
          picture={thumbs.opening}
          hidden={!!project.intro.hidden}
          active={selection.kind === 'intro'}
          onClick={() => onSelect({ kind: 'intro' })}
        />
        {project.cards.map((c, i) => {
          const active = selection.kind === 'card' && selection.id === c.id;
          return (
            <button
              key={c.id}
              draggable
              className={`carditem ${active ? 'active' : ''} ${overId === c.id && dragId !== c.id ? 'over' : ''}`}
              onClick={() => onSelect({ kind: 'card', id: c.id })}
              onDragStart={() => setDragId(c.id)}
              onDragOver={(e) => {
                e.preventDefault();
                setOverId(c.id);
              }}
              onDragLeave={() => setOverId(null)}
              onDrop={() => {
                drop(c.id);
                setDragId(null);
                setOverId(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
            >
              <span className="thumb">
                {thumbs.cards[c.id] ? <img src={thumbs.cards[c.id]} alt="" draggable={false} /> : null}
                <i title={`Color ${letterOf(project, c.palette)}`}>{letterOf(project, c.palette)}</i>
              </span>
              <span className="num">{i + 1}</span>
              <span className="meta">
                <b>{cardSummary(c)}</b>
                <small>{getCardType(c.type).label}</small>
              </span>
            </button>
          );
        })}
        <BookendItem
          label="Closing"
          text={project.outro.headline}
          picture={thumbs.closing}
          hidden={!!project.outro.hidden}
          active={selection.kind === 'outro'}
          onClick={() => onSelect({ kind: 'outro' })}
        />
      </div>
      <AddCard project={project} at={addAt} onAdd={addCard} />
    </div>
  );
}

/** The opening and closing in the card list: fixed at the two ends, so they cannot be dragged. */
function BookendItem({
  label,
  text,
  picture,
  hidden,
  active,
  onClick,
}: {
  label: string;
  text: string;
  picture: string | undefined;
  hidden: boolean;
  active: boolean;
  onClick: () => void;
}): React.JSX.Element {
  return (
    <button className={`carditem bookend ${active ? 'active' : ''} ${hidden ? 'off' : ''}`} onClick={onClick}>
      <span className="thumb">{picture ? <img src={picture} alt="" draggable={false} /> : null}</span>
      <span className="num" />
      <span className="meta">
        <b>{label}</b>
        <small>{hidden ? 'Hidden from the video' : text}</small>
      </span>
    </button>
  );
}
