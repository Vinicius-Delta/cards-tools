/** The whole deck at once: one picture per part, to find a card and to drag it to another place. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { shownCards, type Project } from '../project/schema';
import { CLOSING_MENU, menuAt, OPENING_MENU, type MenuAt } from './CardMenu';
import { useShots } from './ExportScreen';
import { useFlip, useReorderDrag } from './motion';
import { cardSummary, moveCards, type Edit, type Selection } from './Panels';
import type { Preview } from './preview';
import { holds, type Held } from './selection';
import { useDeckThumbs } from './thumbs';

type UrlOf = (asset: string) => string | undefined;

interface Tile {
  key: string;
  select: Selection;
  number: string;
  name: string;
  /** Seconds it lasts in the video; absent for a hidden card. */
  seconds?: number;
  /** A card: it can be dragged. The opening and the closing stay where they are. */
  card: boolean;
}

const seconds = (s: number): string => `${s.toFixed(1)} s`;

export function DeckGrid({
  project,
  preview,
  urlOf,
  selection,
  picked,
  edit,
  onSelect,
  onClear,
  onOpen,
  onMenu,
  locked,
}: {
  project: Project;
  preview: Preview;
  urlOf: UrlOf;
  selection: Selection;
  /** The cards selected together; empty while it is only one. */
  picked: string[];
  edit: Edit;
  /** A click, with the keys held during it. */
  onSelect: (s: Selection, held?: Held) => void;
  /** Back to one card. */
  onClear: () => void;
  /** Leave the grid with this part on the player. */
  onOpen: (s: Selection) => void;
  onMenu: (at: MenuAt) => void;
  /** An agent is editing: nothing is dragged. */
  locked?: boolean;
}): React.JSX.Element {
  const shots = useShots(project, urlOf, 'frame', 480);
  // a hidden card has no frame in the video: its own face stands for it
  const faces = useDeckThumbs(project, urlOf);
  useSyncExternalStore(preview.subscribe, () => `${preview.deckNumber} ${preview.duration}`);
  const shown = shownCards(project);
  const parts = preview.parts && preview.parts.cards.length === shown.length ? preview.parts : null;
  const length = (p: { start: number; end: number } | null | undefined): number | undefined => (p ? p.end - p.start : undefined);

  // the last picture of each part stays while new ones are drawn
  const kept = useRef(new Map<string, string>());
  for (const s of shots) if (s.key) kept.current.set(s.key, s.url);

  const tiles: Tile[] = [
    ...(project.intro.hidden ? [] : [{ key: '@opening', select: { kind: 'intro' } as Selection, number: '', name: 'Opening', seconds: length(parts?.opening), card: false }]),
    ...project.cards.map((c) => {
      const at = shown.findIndex((x) => x.id === c.id);
      return { key: c.id, select: { kind: 'card', id: c.id } as Selection, number: at < 0 ? '' : String(at + 1), name: cardSummary(c), seconds: at < 0 ? undefined : length(parts?.cards[at]), card: true };
    }),
    ...(project.outro.hidden ? [] : [{ key: '@closing', select: { kind: 'outro' } as Selection, number: '', name: 'Closing', seconds: length(parts?.closing), card: false }]),
  ];
  const count = shown.length + (project.intro.hidden ? 0 : 1) + (project.outro.hidden ? 0 : 1);
  const chosen = (t: Tile): boolean => (picked.length ? picked.includes(t.key) : selection.kind === 'card' ? t.key === selection.id : selection.kind === 'intro' ? t.key === '@opening' : selection.kind === 'outro' && t.key === '@closing');

  const move = (id: string, target: string, after: boolean): void => {
    if (id === target) return;
    edit((d) => {
      const from = d.cards.findIndex((c) => c.id === id);
      if (from < 0 || !d.cards.some((c) => c.id === target)) return;
      const [moved] = d.cards.splice(from, 1);
      d.cards.splice(d.cards.findIndex((c) => c.id === target) + (after ? 1 : 0), 0, moved);
    });
  };

  const list = useRef<HTMLUListElement>(null);
  const flip = useFlip(list, tiles.map((t) => t.key).join(), false);
  /** Several cards being dragged, for the words above the grid. */
  const [moving, setMoving] = useState<{ count: number; after: string | null } | null>(null);
  const group = (id: string): string[] => (picked.includes(id) ? picked : [id]);
  const startDrag = useReorderDrag(list, flip, 'both', (id, to) => moveCards(project, edit, group(id), to), { group, onDrag: setMoving });
  /** "after card 5", by the number the card has where it stands now. */
  const landing = (): string => {
    if (!moving?.after) return 'at the start';
    const n = tiles.find((t) => t.key === moving.after)?.number;
    return n ? `after card ${n}` : 'after the hidden card';
  };
  const buttons = (): HTMLButtonElement[] => [...(list.current?.querySelectorAll('button') ?? [])];
  // a card moved by the keyboard keeps the focus
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    buttons().find((b) => b.dataset.key === refocus.current)?.focus();
    refocus.current = null;
  });
  useEffect(() => {
    list.current?.querySelector('li.on')?.scrollIntoView({ block: 'nearest' });
  }, []);

  const keys = (e: React.KeyboardEvent, t: Tile, i: number): void => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step && e.altKey && t.card) {
      e.preventDefault();
      const at = project.cards.findIndex((c) => c.id === t.key);
      const to = project.cards[at + step];
      if (to) {
        refocus.current = t.key;
        move(t.key, to.id, step > 0);
      }
    } else if (step) {
      e.preventDefault();
      const next = tiles[i + step];
      if (next) {
        buttons()[i + step]?.focus();
        onSelect(next.select);
      }
    } else if (e.key === 'Enter' && chosen(t)) {
      e.preventDefault();
      onOpen(t.select);
    }
  };

  return (
    <section className="deckgrid" aria-label="All cards">
      <header>
        {moving ? (
          <>
            <b>Moving {moving.count} cards</b>
            <span>Drop to place them {landing()} · Esc cancels</span>
          </>
        ) : picked.length ? (
          <>
            <div>
              <b>
                {picked.length} of {project.cards.length} cards selected
              </b>
              <button type="button" className="clear" onClick={onClear}>
                Clear
              </button>
            </div>
            <span>Click, Shift+click or Ctrl+click to select · Drag to reorder</span>
          </>
        ) : (
          <>
            <b>
              {count} {count === 1 ? 'part' : 'parts'} · {seconds(preview.duration)}
            </b>
            <span>Click to edit · Double-click to open in the player · Drag to reorder</span>
          </>
        )}
      </header>
      <ul
        ref={list}
        className={project.format === '16:9' ? 'wide' : 'tall'}
        onMouseDown={(e) => {
          if (holds(e)) e.preventDefault();
        }}
      >
        {tiles.map((t, i) => {
          const picture = t.seconds === undefined && t.card ? faces.cards[t.key] : kept.current.get(t.key);
          const hidden = t.card && !t.number;
          return (
            <li
              key={t.key}
              className={[chosen(t) ? 'on' : '', chosen(t) && picked.length ? 'picked' : '', hidden ? 'off' : '', t.card ? 'movable' : ''].filter(Boolean).join(' ')}
              data-flip={t.key}
              data-drag={t.card ? t.key : undefined}
              onPointerDown={t.card && !locked ? startDrag : undefined}
            >
              <button
                type="button"
                data-key={t.key}
                aria-pressed={chosen(t)}
                aria-label={`${t.number ? `${t.number}. ` : ''}${t.name}${hidden ? ', hidden' : ''}`}
                onClick={(e) => onSelect(t.select, e)}
                onDoubleClick={(e) => {
                  if (!holds(e)) onOpen(t.select);
                }}
                onContextMenu={(e) => {
                  if (!picked.includes(t.key)) onSelect(t.select);
                  onMenu(menuAt(e, t.card ? t.key : t.key === '@opening' ? OPENING_MENU : CLOSING_MENU));
                }}
                onKeyDown={(e) => keys(e, t, i)}
              >
                {picture ? <img src={picture} alt="" draggable={false} /> : null}
              </button>
              <span className="name">
                {t.number ? <i>{t.number}</i> : null}
                <span>{t.name}</span>
                <small>{hidden ? 'Hidden' : t.seconds === undefined ? '' : seconds(t.seconds)}</small>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
