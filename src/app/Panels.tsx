import { useContext, useEffect, useRef, useState } from 'react';
import { cardTypeName } from '../cards';
import { clockText, isVideoName, trimRange, trimRequest } from '../project/media';
import type { Project, ProjectCard } from '../project/schema';
import { AddCard } from './AddCard';
import { CardMenu, type MenuAt } from './CardMenu';
import { FieldContext, LineInput } from './Fields';
import { EyeIcon } from './icons';
import { useDeckThumbs } from './thumbs';

export type Selection = { kind: 'intro' } | { kind: 'outro' } | { kind: 'card'; id: string };
export type Edit = (produce: (draft: Project) => void, coalesceKey?: string) => void;

/** One-line description of a card for the list. */
export function cardSummary(c: ProjectCard): string {
  const d = c.data;
  const pick = (k: string): string => (typeof d[k] === 'string' ? (d[k] as string) : '');
  return pick('title') || pick('name') || cardTypeName(c);
}

// ---- left: deck name, header, cards ----------------------------------------------------------------
export function DeckList({
  project,
  selection,
  onSelect,
  edit,
  addCard,
  onFromText,
  onFromImages,
  onRetype,
}: {
  project: Project;
  selection: Selection;
  onSelect: (s: Selection) => void;
  edit: Edit;
  addCard: (typeId: string, palette: string) => void;
  onFromText: () => void;
  onFromImages: () => void;
  onRetype: (cardId: string, typeId: string) => void;
}): React.JSX.Element {
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const activeRow = useRef<HTMLButtonElement>(null);
  // the selection follows the video while it plays: keep the picked row in view
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' });
  }, [selection]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const { urlOf, videoInfo } = useContext(FieldContext);
  const thumbs = useDeckThumbs(project, urlOf);
  /** The card's type, or for a card that plays a video, that and its length. */
  const kindOf = (c: ProjectCard): string => {
    const image = c.data.image;
    if (c.type !== 'full-image' || !isVideoName(image)) return cardTypeName(c);
    const info = videoInfo(image);
    if (!info) return 'Video';
    const asked = trimRequest(c.data);
    const part = trimRange(asked.from, asked.to, info.duration);
    return `Video · ${clockText(part.to - part.from)}`;
  };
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
          <LineInput className="deckname" value={project.name} onChange={(v) => edit((d) => (d.name = v), 'name')} />
        </label>
        <div role="group" aria-label="Video header">
          <span>Video header</span>
          <div className="headerfields">
            <LineInput label="Header name" value={project.header.brand} onChange={(v) => edit((d) => (d.header.brand = v), 'brand')} />
            <LineInput label="Header suffix" value={project.header.suffix} onChange={(v) => edit((d) => (d.header.suffix = v), 'suffix')} />
          </div>
        </div>
        <label>
          <span>Card footer</span>
          <LineInput value={project.header.footer} placeholder="Brand only" onChange={(v) => edit((d) => (d.header.footer = v), 'footer')} />
        </label>
      </div>
      <div className="section">Cards ({project.cards.length})</div>
      <div className={`cards ${project.format === '16:9' ? 'wide' : ''}`}>
        <BookendItem
          label="Opening"
          text={project.intro.headline}
          picture={thumbs.opening}
          hidden={!!project.intro.hidden}
          active={selection.kind === 'intro'}
          onClick={() => onSelect({ kind: 'intro' })}
          onToggle={() => edit((d) => (d.intro.hidden = !d.intro.hidden))}
        />
        {project.cards.map((c, i) => {
          // the same number the card shows in the video; a hidden card has none
          const place = c.hidden ? null : project.cards.slice(0, i + 1).filter((x) => !x.hidden).length;
          const active = selection.kind === 'card' && selection.id === c.id;
          return (
            <div
              key={c.id}
              className={`cardrow ${c.hidden ? 'off' : ''} ${overId === c.id && dragId !== c.id ? 'over' : ''}`}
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
            >
              <button
                draggable
                ref={active ? activeRow : undefined}
                className={`carditem ${active ? 'active' : ''}`}
                title="Right-click for color and template"
                onClick={() => onSelect({ kind: 'card', id: c.id })}
                onContextMenu={(e) => {
                  e.preventDefault();
                  // the menu key gives no pointer position: use the row's
                  const r = e.currentTarget.getBoundingClientRect();
                  const byKey = e.button !== 2;
                  onSelect({ kind: 'card', id: c.id });
                  setMenu({ cardId: c.id, x: byKey ? r.right - 40 : e.clientX, y: byKey ? r.top + r.height / 2 : e.clientY, anchor: e.currentTarget });
                }}
                onDragStart={() => setDragId(c.id)}
                onDragEnd={() => {
                  setDragId(null);
                  setOverId(null);
                }}
              >
                <span className="thumb">
                  {thumbs.cards[c.id] ? <img src={thumbs.cards[c.id]} alt="" draggable={false} /> : null}
                </span>
                <span className="num">{place ?? '–'}</span>
                <span className="meta">
                  <b>{cardSummary(c)}</b>
                  <small>{c.hidden ? 'Hidden from the video' : kindOf(c)}</small>
                </span>
              </button>
              <Eye
                name={`Card ${i + 1}`}
                hidden={!!c.hidden}
                onToggle={() =>
                  edit((d) => {
                    const x = d.cards.find((y) => y.id === c.id);
                    if (x) x.hidden = x.hidden ? undefined : true;
                  })
                }
              />
            </div>
          );
        })}
        <BookendItem
          label="Closing"
          text={project.outro.headline}
          picture={thumbs.closing}
          hidden={!!project.outro.hidden}
          active={selection.kind === 'outro'}
          onClick={() => onSelect({ kind: 'outro' })}
          onToggle={() => edit((d) => (d.outro.hidden = !d.outro.hidden))}
        />
      </div>
      <AddCard project={project} at={addAt} onAdd={addCard} onFromText={onFromText} onFromImages={onFromImages} />
      {menu ? <CardMenu project={project} at={menu} edit={edit} onRetype={onRetype} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}

/** Whether this part is in the video. Always visible, so what is left out can be seen at a glance. */
function Eye({ name, hidden, onToggle }: { name: string; hidden: boolean; onToggle: () => void }): React.JSX.Element {
  return (
    <button type="button" className="eye" aria-pressed={!hidden} aria-label={`${name} in video`} title={hidden ? 'Show in video' : 'Hide from video'} onClick={onToggle}>
      <EyeIcon off={hidden} />
    </button>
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
  onToggle,
}: {
  label: string;
  text: string;
  picture: string | undefined;
  hidden: boolean;
  active: boolean;
  onClick: () => void;
  onToggle: () => void;
}): React.JSX.Element {
  return (
    <div className={`cardrow ${hidden ? 'off' : ''}`}>
      <button className={`carditem bookend ${active ? 'active' : ''}`} onClick={onClick}>
        <span className="thumb">{picture ? <img src={picture} alt="" draggable={false} /> : null}</span>
        <span className="num" />
        <span className="meta">
          <b>{label}</b>
          <small>{hidden ? 'Hidden from the video' : text}</small>
        </span>
      </button>
      <Eye name={label} hidden={hidden} onToggle={onToggle} />
    </div>
  );
}
