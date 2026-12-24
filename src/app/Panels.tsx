import { useContext, useEffect, useRef, useState, useMemo } from 'react';
import { cardTypeName } from '../cards';
import { clockText, isVideoName, trimRange, trimRequest } from '../project/media';
import type { Project, ProjectCard } from '../project/schema';
import { AddCard } from './AddCard';
import { CardMenu, type MenuAt } from './CardMenu';
import { FieldContext, LineInput, Meter } from './Fields';
import { chromeCut, chromeLimit, type ChromeKey } from './limits';
import { useFlip, useReorderDrag } from './motion';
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
  const chrome = useChromeMeters(project);
  // the header's two fields are too narrow to say it under each: one line for both
  const { brand, suffix } = chrome;
  const headerNote = brand.cut ? 'Too long: the card cuts the name' : suffix.cut ? 'Too long for the video header' : [brand, suffix].some((m) => m.length > m.limit) ? 'Above the safe length' : '';
  const cards = useRef<HTMLDivElement>(null);
  const flip = useFlip(cards, project.cards.map((c) => c.id).join(), true);
  const startDrag = useReorderDrag(cards, flip, 'y', (id, to) =>
    edit((d) => {
      const from = d.cards.findIndex((c) => c.id === id);
      if (from < 0) return;
      const [moved] = d.cards.splice(from, 1);
      d.cards.splice(to, 0, moved);
    }),
  );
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
            {(['brand', 'suffix'] as const).map((key) => (
              <div key={key}>
                <LineInput label={key === 'brand' ? 'Header name' : 'Header suffix'} value={project.header[key]} onChange={(v) => edit((d) => (d.header[key] = v), key)} />
                <Meter silent {...chrome[key]} />
              </div>
            ))}
          </div>
          {headerNote && (
            <small className="chromenote" role="status">
              {headerNote}
            </small>
          )}
        </div>
        <div>
          <label>
            <span>Card footer</span>
            <LineInput value={project.header.footer} placeholder="Brand only" onChange={(v) => edit((d) => (d.header.footer = v), 'footer')} />
          </label>
          <Meter {...chrome.footer} />
        </div>
      </div>
      <div className="section">Cards ({project.cards.length})</div>
      <div ref={cards} className={`cards ${project.format === '16:9' ? 'wide' : ''}`}>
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
              className={`cardrow ${c.hidden ? 'off' : ''}`}
              data-flip={c.id}
              data-drag={c.id}
              onPointerDown={startDrag}
            >
              <button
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

/** The counters of the deck's header and footer: what is typed, what is safe and what is cut. */
function useChromeMeters(project: Project): Record<ChromeKey, { length: number; limit: number; cut: boolean }> {
  // text is measured with the deck's fonts, so it is measured again once they arrive
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const again = (): void => setEpoch((n) => n + 1);
    document.fonts.addEventListener('loadingdone', again);
    return () => document.fonts.removeEventListener('loadingdone', again);
  }, []);
  const { brand, suffix, footer } = project.header;
  return useMemo(() => {
    const meter = (key: ChromeKey) => ({ length: [...project.header[key]].length, limit: chromeLimit(project, key), cut: !!chromeCut(project, key, project.header[key]) });
    return { brand: meter('brand'), suffix: meter('suffix'), footer: meter('footer') };
    // only the header, the fonts and the format change the measures
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand, suffix, footer, project.fonts, project.format, epoch]);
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
