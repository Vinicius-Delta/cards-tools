import { useContext, useEffect, useRef } from 'react';
import { cardTypeName } from '../cards';
import { clockText, isVideoName, trimRange, trimRequest } from '../project/media';
import { linkedCards, type Project, type ProjectCard } from '../project/schema';
import { AddCard } from './AddCard';
import { CLOSING_MENU, menuAt, OPENING_MENU, type MenuAt } from './CardMenu';
import { FieldContext } from './Fields';
import { useFlip, useReorderDrag } from './motion';
import { EyeIcon } from './icons';
import { holds, type Held } from './selection';
import { useDeckThumbs } from './thumbs';

export type Selection = { kind: 'intro' } | { kind: 'outro' } | { kind: 'card'; id: string };
export type Edit = (produce: (draft: Project) => void, coalesceKey?: string) => void;

/** One-line description of a card for the list. */
export function cardSummary(c: ProjectCard): string {
  const d = c.data;
  const pick = (k: string): string => (typeof d[k] === 'string' ? (d[k] as string) : '');
  if (c.blocks && !c.blocks.length) return 'Untitled card';
  // a picture of a slide or page with no title is named by where it came from
  const from = c.slide && (c.slide.title || `${c.slide.kind === 'pdf' ? 'Page' : 'Slide'} ${c.slide.n}`);
  // a grid card goes by the line under it
  return pick('title') || pick('name') || from || (c.type === 'grid' && pick('line')) || cardTypeName(c);
}

// ---- left: the cards ----------------------------------------------------------------
export function DeckList({
  project,
  selection,
  picked,
  onSelect,
  onClear,
  edit,
  addCard,
  onFromText,
  onFromImages,
  onFromPptx,
  onMenu,
  locked,
  marked,
  warned,
}: {
  project: Project;
  selection: Selection;
  /** The cards selected together; empty while it is only one. */
  picked: string[];
  /** A click, with the keys held during it. */
  onSelect: (s: Selection, held?: Held) => void;
  /** Back to one card. */
  onClear: () => void;
  edit: Edit;
  addCard: (typeId: string, palette: string) => void;
  onFromText: () => void;
  onFromImages: () => void;
  onFromPptx: () => void;
  onMenu: (at: MenuAt) => void;
  /** An agent is editing: cards can be picked and looked at, nothing else. */
  locked?: boolean;
  /** The card the agent changed last. */
  marked?: string;
  /** How many reading warnings each card has, by id. */
  warned?: Record<string, { length: number }>;
}): React.JSX.Element {
  const activeRow = useRef<HTMLButtonElement>(null);
  // the selection follows the video while it plays: keep the picked row in view
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' });
  }, [selection]);
  const markedRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    markedRow.current?.scrollIntoView({ block: 'nearest' });
  }, [marked]);
  const { urlOf, videoInfo } = useContext(FieldContext);
  const thumbs = useDeckThumbs(project, urlOf);
  /** The card's type, or for a card that plays a video, that and its length. */
  const kindOf = (c: ProjectCard): string => {
    if (c.type === 'grid') {
      const n = linkedCards(project, c).length;
      return `Grid · ${n} ${n === 1 ? 'card' : 'cards'}`;
    }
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
  const cards = useRef<HTMLDivElement>(null);
  const flip = useFlip(cards, project.cards.map((c) => c.id).join(), true);
  const group = (id: string): string[] => (picked.includes(id) ? picked : [id]);
  const startDrag = useReorderDrag(cards, flip, 'y', (id, to) => moveCards(project, edit, group(id), to), { group });
  return (
    <div className="decklist">
      {picked.length ? (
        <div className="section some">
          <span>
            {picked.length} of {project.cards.length} selected
          </span>
          <button type="button" onClick={onClear}>
            Clear
          </button>
        </div>
      ) : (
        <div className="section">Cards ({project.cards.length})</div>
      )}
      <div
        ref={cards}
        className={`cards ${project.format === '16:9' ? 'wide' : ''}`}
        // Shift+click must not mark the words on screen
        onMouseDown={(e) => {
          if (holds(e)) e.preventDefault();
        }}
      >
        <BookendItem
          label="Opening"
          text={project.intro.headline}
          picture={thumbs.opening}
          hidden={!!project.intro.hidden}
          active={selection.kind === 'intro' && !picked.length}
          onClick={() => onSelect({ kind: 'intro' })}
          onContextMenu={(e) => {
            onSelect({ kind: 'intro' });
            onMenu(menuAt(e, OPENING_MENU));
          }}
          onToggle={() => edit((d) => (d.intro.hidden = !d.intro.hidden))}
          locked={locked}
        />
        {project.cards.map((c, i) => {
          // the same number the card shows in the video; a hidden card has none
          const place = c.hidden ? null : project.cards.slice(0, i + 1).filter((x) => !x.hidden).length;
          const current = selection.kind === 'card' && selection.id === c.id;
          const active = picked.length ? picked.includes(c.id) : current;
          return (
            <div
              key={c.id}
              ref={c.id === marked ? markedRow : undefined}
              className={`cardrow ${c.hidden ? 'off' : ''} ${c.id === marked ? 'marked' : ''}`}
              data-flip={c.id}
              data-drag={c.id}
              onPointerDown={locked ? undefined : startDrag}
            >
              <button
                ref={current ? activeRow : undefined}
                className={`carditem ${active ? 'active' : ''}`}
                title="Right-click for actions"
                aria-current={active || undefined}
                onClick={(e) => onSelect({ kind: 'card', id: c.id }, e)}
                onContextMenu={(e) => {
                  // on one of the selected cards, the menu is for all of them
                  if (!picked.includes(c.id)) onSelect({ kind: 'card', id: c.id });
                  onMenu(menuAt(e, c.id));
                }}
              >
                <span className={thumbs.own[c.id] ? 'thumb own' : 'thumb'}>
                  {thumbs.cards[c.id] ? <img src={thumbs.own[c.id] ?? thumbs.cards[c.id]} alt="" draggable={false} style={thumbs.zoom[c.id] ? { scale: String(thumbs.zoom[c.id]) } : undefined} /> : null}
                </span>
                <span className="num">{place ?? '–'}</span>
                <span className="meta">
                  <b>{cardSummary(c)}</b>
                  <small>
                    {c.hidden ? 'Hidden from the video' : kindOf(c)}
                    {!c.hidden && warned?.[c.id] ? <em className="warns"> · {warned[c.id].length === 1 ? '1 warning' : `${warned[c.id].length} warnings`}</em> : null}
                  </small>
                </span>
              </button>
              <Eye
                name={`Card ${i + 1}`}
                hidden={!!c.hidden}
                locked={locked}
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
          active={selection.kind === 'outro' && !picked.length}
          onClick={() => onSelect({ kind: 'outro' })}
          onContextMenu={(e) => {
            onSelect({ kind: 'outro' });
            onMenu(menuAt(e, CLOSING_MENU));
          }}
          onToggle={() => edit((d) => (d.outro.hidden = !d.outro.hidden))}
          locked={locked}
        />
      </div>
      <div inert={locked} className="addwrap">
        <AddCard project={project} at={addAt} onAdd={addCard} onFromText={onFromText} onFromImages={onFromImages} onFromPptx={onFromPptx} />
      </div>
    </div>
  );
}

/** Takes the cards of `ids`, in the order they have, and puts them together at `to` among the rest. */
export function moveCards(project: Project, edit: Edit, ids: string[], to: number): void {
  const order = (cards: ProjectCard[]): ProjectCard[] => {
    const rest = cards.filter((c) => !ids.includes(c.id));
    rest.splice(to, 0, ...cards.filter((c) => ids.includes(c.id)));
    return rest;
  };
  // let go where they were: no step to undo
  if (order(project.cards).every((c, i) => c === project.cards[i])) return;
  edit((d) => {
    d.cards = order(d.cards);
  });
}

/** Whether this part is in the video. Always visible, so what is left out can be seen at a glance. */
function Eye({ name, hidden, onToggle, locked }: { name: string; hidden: boolean; onToggle: () => void; locked?: boolean }): React.JSX.Element {
  return (
    <button type="button" disabled={locked} className="eye" aria-pressed={!hidden} aria-label={`${name} in video`} title={hidden ? 'Show in video' : 'Hide from video'} onClick={onToggle}>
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
  onContextMenu,
  onToggle,
  locked,
}: {
  label: string;
  text: string;
  picture: string | undefined;
  hidden: boolean;
  active: boolean;
  onClick: () => void;
  /** Where the part has actions of its own. */
  onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onToggle: () => void;
  locked?: boolean;
}): React.JSX.Element {
  return (
    <div className={`cardrow ${hidden ? 'off' : ''}`}>
      <button className={`carditem bookend ${active ? 'active' : ''}`} title={onContextMenu ? 'Right-click for actions' : undefined} onClick={onClick} onContextMenu={onContextMenu}>
        <span className="thumb">{picture ? <img src={picture} alt="" draggable={false} /> : null}</span>
        <span className="num" />
        <span className="meta">
          <b>{label}</b>
          <small>{hidden ? 'Hidden from the video' : text}</small>
        </span>
      </button>
      <Eye name={label} hidden={hidden} onToggle={onToggle} locked={locked} />
    </div>
  );
}
