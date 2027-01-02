/** The Content panel of a grid card: which cards it shows, in what order, and the color between them. */
import { useContext, useEffect, useRef, useState } from 'react';
import { cardTypeName } from '../cards';
import { GRID_GAP_COLOR, GRID_MAX } from '../cards/grid';
import { linkedCards, type Project, type ProjectCard } from '../project/schema';
import { FieldContext } from './Fields';
import { cardNumber } from './MultiPanel';
import { cardSummary } from './Panels';
import { useFlip, useReorderDrag } from './motion';
import { cardFace, faceThumb } from './thumbs';

/** A small picture of each of `cards`, redrawn when one of them changes. */
function usePictures(project: Project, cards: ProjectCard[]): Record<string, string> {
  const { urlOf } = useContext(FieldContext);
  const [pics, setPics] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    void Promise.all(cards.map(async (c) => [c.id, (await faceThumb(cardFace(project, c.id, urlOf, project.cards.indexOf(c)))).url] as const)).then((all) => {
      if (live) setPics(Object.fromEntries(all));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, urlOf]);
  return pics;
}

export function GridFields({ project, card, mut, onOpen }: { project: Project; card: ProjectCard; mut: (fn: (c: ProjectCard) => void, key?: string) => void; /** Shows one of the cards in the panel. */ onOpen: (id: string) => void }): React.JSX.Element {
  const linked = linkedCards(project, card);
  const ids = linked.map((c) => c.id);
  const others = project.cards.filter((c) => c.type !== 'grid' && !ids.includes(c.id));
  const pics = usePictures(project, linked);
  const list = useRef<HTMLDivElement>(null);
  const flip = useFlip(list, ids.join(), true);
  const setCells = (cells: string[]): void => mut((c) => (c.data.cells = cells));
  const move = (id: string, to: number): void => {
    const next = ids.filter((x) => x !== id);
    next.splice(Math.max(0, to), 0, id);
    if (next.join() !== ids.join()) setCells(next);
  };
  const startDrag = useReorderDrag(list, flip, 'y', move);
  const gap = String(card.data.gap ?? '');
  const gaps: [string, string, string][] = [['', 'Dark', GRID_GAP_COLOR], ...Object.entries(project.theme.palettes).map(([name, p], i): [string, string, string] => [name, `Color ${'ABCDE'[i]}`, p.top])];
  return (
    <section className="block gridfields">
      <h4>Grid card</h4>
      <small className="hint">Updates by itself when its cards change. A deleted card leaves the grid.</small>
      <div className="cellshead">
        <b>Cards</b>
        <small>{linked.length > 1 ? 'Drag to reorder' : ''}</small>
      </div>
      <div ref={list} className="cells">
        {linked.map((c, i) => {
          const number = cardNumber(project, c.id);
          return (
            <div key={c.id} className="cell" data-flip={c.id} data-drag={c.id} onPointerDown={startDrag}>
              <button
                type="button"
                className="grip"
                aria-label={`Move ${cardSummary(c)}, place ${i + 1} of ${linked.length}. Arrow keys move it.`}
                onKeyDown={(e) => {
                  const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                  if (!d) return;
                  e.preventDefault();
                  e.stopPropagation();
                  move(c.id, i + d);
                }}
              >
                ⠿
              </button>
              <span className="pic">{pics[c.id] ? <img src={pics[c.id]} alt="" draggable={false} /> : null}</span>
              <span className="meta">
                <b title={cardSummary(c)}>{cardSummary(c)}</b>
                <small>{number ? `Card ${number}` : 'Hidden from the video'}</small>
              </span>
              <button type="button" className="open" title={`Edit this card (${cardTypeName(c)})`} onClick={() => onOpen(c.id)}>
                Edit ›
              </button>
              <button type="button" className="take" title="Take it off the grid" aria-label={`Take ${cardSummary(c)} off the grid`} disabled={linked.length === 1} onClick={() => setCells(ids.filter((x) => x !== c.id))}>
                ✕
              </button>
            </div>
          );
        })}
      </div>
      <select
        className="addcell"
        aria-label="Add a card to the grid"
        value=""
        disabled={linked.length >= GRID_MAX || !others.length}
        onChange={(e) => e.target.value && setCells([...ids, e.target.value])}
      >
        <option value="">{linked.length >= GRID_MAX ? `A grid holds at most ${GRID_MAX}` : '+ Add a card to the grid'}</option>
        {others.map((c) => (
          <option key={c.id} value={c.id}>
            {cardNumber(project, c.id) ?? '–'}. {cardSummary(c)}
          </option>
        ))}
      </select>
      <div className="cellshead">
        <b>Gap color</b>
      </div>
      <div className="bigswatches ends" role="group" aria-label="Gap color">
        {gaps.map(([value, label, color]) => (
          <button key={value} type="button" aria-pressed={gap === value} aria-label={label} title={label} onClick={() => mut((c) => (c.data.gap = value))}>
            <span className="sw" style={{ display: 'block', background: color }} />
          </button>
        ))}
      </div>
    </section>
  );
}
