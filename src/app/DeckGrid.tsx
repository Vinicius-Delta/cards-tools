/** The whole deck at once: one picture per part, to find a card and to drag it to another place. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { shownCards, type Project } from '../project/schema';
import { useShots } from './ExportScreen';
import { cardSummary, type Edit, type Selection } from './Panels';
import type { Preview } from './preview';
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
  edit,
  onSelect,
  onOpen,
}: {
  project: Project;
  preview: Preview;
  urlOf: UrlOf;
  selection: Selection;
  edit: Edit;
  onSelect: (s: Selection) => void;
  /** Leave the grid with this part on the player. */
  onOpen: (s: Selection) => void;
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
  const chosen = (t: Tile): boolean => (selection.kind === 'card' ? t.key === selection.id : selection.kind === 'intro' ? t.key === '@opening' : selection.kind === 'outro' && t.key === '@closing');

  const [drag, setDrag] = useState<string | null>(null);
  // where a dropped card would land: before or after the card under the pointer
  const [aim, setAim] = useState<{ key: string; after: boolean } | null>(null);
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
        <b>
          {count} {count === 1 ? 'part' : 'parts'} · {seconds(preview.duration)}
        </b>
        <span>Click to edit · Double-click to open in the player · Drag to reorder</span>
      </header>
      <ul ref={list} className={project.format === '16:9' ? 'wide' : 'tall'}>
        {tiles.map((t, i) => {
          const picture = t.seconds === undefined && t.card ? faces.cards[t.key] : kept.current.get(t.key);
          const hidden = t.card && !t.number;
          return (
            <li
              key={t.key}
              className={[chosen(t) ? 'on' : '', hidden ? 'off' : '', drag === t.key ? 'dragged' : '', aim?.key === t.key ? (aim.after ? 'after' : 'before') : ''].filter(Boolean).join(' ')}
              onDragOver={(e) => {
                if (!drag || !t.card) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const after = e.clientX > r.x + r.width / 2;
                setAim((a) => (a?.key === t.key && a.after === after ? a : { key: t.key, after }));
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setAim((a) => (a?.key === t.key ? null : a))}
              onDrop={(e) => {
                e.preventDefault();
                if (drag && aim) move(drag, aim.key, aim.after);
                setDrag(null);
                setAim(null);
              }}
            >
              <button
                type="button"
                data-key={t.key}
                draggable={t.card}
                aria-pressed={chosen(t)}
                aria-label={`${t.number ? `${t.number}. ` : ''}${t.name}${hidden ? ', hidden' : ''}`}
                onClick={() => onSelect(t.select)}
                onDoubleClick={() => onOpen(t.select)}
                onKeyDown={(e) => keys(e, t, i)}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', t.name);
                  setDrag(t.key);
                }}
                onDragEnd={() => {
                  setDrag(null);
                  setAim(null);
                }}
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
