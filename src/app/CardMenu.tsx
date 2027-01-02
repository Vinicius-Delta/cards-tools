/**
 * Right-click on a card or on either end of the video, in the list or the grid: what can be done with it, a card's
 * color, and the template.
 */
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sameBlocks, templateBlocks } from '../cards';
import { retype } from '../project/retype';
import { canMerge, type Project, type ProjectCard } from '../project/schema';
import { FieldContext } from './Fields';
import { EndTemplates, type End } from './EndTemplates';
import { ChevronIcon, CopyIcon, CutIcon, EyeIcon, GridIcon, PasteIcon, PlusIcon, TrashIcon } from './icons';
import { cardNumber, sharedColor, type GroupActions } from './MultiPanel';
import type { Edit } from './Panels';
import { retypedFace, TemplateGrid, useTemplatePics } from './TemplateGrid';
import { CardColors } from './ThemeColors';

/** What the menu is opened on when it is not a card (card ids never start with "@"). */
export const OPENING_MENU = '@opening';
export const CLOSING_MENU = '@closing';

export interface MenuAt {
  cardId: string;
  x: number;
  y: number;
  anchor: HTMLElement;
}

/** Where the menu opens: at the pointer, or on the item itself for the menu key. */
export function menuAt(e: React.MouseEvent<HTMLElement>, cardId: string): MenuAt {
  e.preventDefault();
  // the menu key gives no pointer position
  const r = e.currentTarget.getBoundingClientRect();
  const byKey = e.button !== 2;
  return { cardId, x: byKey ? r.right - 40 : e.clientX, y: byKey ? r.top + r.height / 2 : e.clientY, anchor: e.currentTarget };
}

const MAC = navigator.platform.startsWith('Mac');
const MOD = MAC ? '⌘' : 'Ctrl+';

export interface CardActions extends GroupActions {
  /** A blank card after `afterId`. */
  add: (afterId: string) => void;
  paste: (afterId: string) => void;
}

interface Props {
  project: Project;
  at: MenuAt;
  edit: Edit;
  canPaste: boolean;
  actions: CardActions;
  /** The cards selected together, in deck order; empty while it is only one. */
  picked: string[];
  onRetype: (cardId: string, typeId: string) => void;
  onClose: () => void;
}

export function CardMenu(props: Props): React.JSX.Element | null {
  const end = props.at.cardId === OPENING_MENU ? 'intro' : props.at.cardId === CLOSING_MENU ? 'outro' : null;
  if (end) return <EndMenu key={`${end} ${props.at.x} ${props.at.y}`} {...props} end={end} />;
  // the card can go away under the menu (undo)
  const card = props.project.cards.find((c) => c.id === props.at.cardId);
  return card ? <Menu key={`${props.at.cardId} ${props.at.x} ${props.at.y}`} {...props} card={card} /> : null;
}

/** A menu at the pointer with one item that opens a panel beside it. */
function useFlyoutMenu(at: MenuAt, onClose: () => void) {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const fly = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<React.CSSProperties>({ left: at.x, top: 0, visibility: 'hidden' });
  /** The templates beside the menu; `focus` when opened from the keyboard. */
  const [sub, setSub] = useState<{ focus: boolean } | null>(null);
  const [flyPlace, setFlyPlace] = useState<React.CSSProperties>({ left: 0, top: 0, visibility: 'hidden' });
  const closing = useRef(0);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setPlace({
      left: Math.max(8, Math.min(at.x + 2, window.innerWidth - el.offsetWidth - 8)),
      top: Math.max(8, Math.min(at.y - 8, window.innerHeight - el.offsetHeight - 8)),
    });
  }, [at]);

  useEffect(() => {
    if (place.visibility !== 'hidden' && !root.current?.contains(document.activeElement)) box.current?.focus();
  }, [place]);

  const trigger = (): HTMLButtonElement | null => box.current?.querySelector('[data-sub]') ?? null;

  // beside the menu, level with the item that opened it, on whichever side has room
  useLayoutEffect(() => {
    const el = fly.current;
    const menu = box.current;
    if (!sub || !el || !menu) {
      setFlyPlace({ left: 0, top: 0, visibility: 'hidden' });
      return;
    }
    const fit = (): void => {
      const m = menu.getBoundingClientRect();
      const t = trigger()!.getBoundingClientRect();
      const right = m.right + 4;
      const left = right + el.offsetWidth <= window.innerWidth - 8 ? right : Math.max(8, m.left - el.offsetWidth - 4);
      setFlyPlace({ left, top: Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, t.top - 36)) });
    };
    fit();
    const grown = new ResizeObserver(fit);
    grown.observe(el);
    return () => grown.disconnect();
  }, [!!sub, place]);

  useEffect(() => {
    if (sub?.focus && flyPlace.visibility !== 'hidden' && !fly.current?.contains(document.activeElement)) {
      const el = fly.current!;
      (el.querySelector<HTMLElement>('[aria-pressed="true"]') ?? el.querySelector<HTMLElement>('.tgrid button'))?.focus();
    }
  }, [sub, flyPlace]);

  useEffect(() => {
    const outside = (e: PointerEvent): void => {
      if (!root.current?.contains(e.target as Node)) close.current();
    };
    const resize = (): void => close.current();
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', resize);
      window.clearTimeout(closing.current);
    };
  }, []);

  const leave = (): void => {
    onClose();
    at.anchor.focus();
  };
  /** The pointer on an item: the templates open over theirs, and leave after a moment over any other. */
  const over = (opens = false) => (): void => {
    window.clearTimeout(closing.current);
    if (opens) setSub((s) => s ?? { focus: false });
    else closing.current = window.setTimeout(() => setSub(null), 250);
  };
  return { root, box, fly, place, sub, setSub, flyPlace, trigger, leave, over };
}

/** The templates beside the menu are all in sight, so they are wider than the gallery's: four across. */
const COLUMNS = 5;
/** Pixels across of their pictures: twice the size they show at, for dense screens. */
const PIC = 240;

function Menu({ project, card, at, canPaste, actions, picked, onRetype, onClose }: Props & { card: ProjectCard }): React.JSX.Element {
  /** Opened on one of several selected cards, the menu acts on all of them. */
  const ids = picked.includes(card.id) ? picked : [card.id];
  const many = ids.length > 1;
  const cards = project.cards.filter((c) => ids.includes(c.id));
  const last = ids[ids.length - 1];
  const lastNumber = cardNumber(project, last);
  const count = many ? ` ${cards.length} cards` : '';
  const allHidden = cards.every((c) => c.hidden);
  const { root, box, fly, place, sub, setSub, flyPlace, trigger, leave, over } = useFlyoutMenu(at, onClose);
  const run = (action: () => void): void => {
    leave();
    action();
  };
  // drawn as the menu opens, so that they are there by the time the pointer reaches "Change template"
  const { urlOf } = useContext(FieldContext);
  const pics = useTemplatePics((id) => ({ ...retypedFace(project, card, retype(card, id).card, urlOf), width: PIC }), [project, card.id], !many && card.type !== 'grid');

  const shortcut = (e: React.KeyboardEvent): (() => void) | null => {
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'g' && canMerge(cards)) return () => actions.merge(ids);
      if (k === 'd') return () => actions.duplicate(ids);
      if (k === 'x') return () => actions.cut(ids);
      if (k === 'c') return () => actions.copy(ids);
      if (k === 'v' && canPaste) return () => actions.paste(last);
      return null;
    }
    return e.key === 'Delete' || (MAC && e.key === 'Backspace') ? () => actions.remove(ids) : null;
  };

  const keys = (e: React.KeyboardEvent): void => {
    // nothing behind the menu reacts to what is typed into it
    e.stopPropagation();
    const focused = document.activeElement as HTMLElement | null;
    const action = shortcut(e);
    if (action) {
      e.preventDefault();
      run(action);
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (sub) {
        trigger()?.focus();
        setSub(null);
      } else leave();
    } else if (box.current?.contains(focused)) {
      const all = [...box.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const i = all.indexOf(focused as HTMLButtonElement);
      const swatch = !!focused?.closest('.bigswatches');
      const step = e.key === 'ArrowDown' || (swatch && e.key === 'ArrowRight') ? 1 : e.key === 'ArrowUp' || (swatch && e.key === 'ArrowLeft') ? -1 : 0;
      if (step) {
        e.preventDefault();
        all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length]?.focus();
      } else if (focused?.dataset.sub !== undefined && e.key === 'ArrowRight') {
        e.preventDefault();
        setSub({ focus: true });
      }
    }
  };

  const item = (icon: React.ReactNode, label: string, keysShown: string, action: () => void, disabled = false, className = ''): React.JSX.Element => (
    <button type="button" role="menuitem" className={`item ${className}`} disabled={disabled} onPointerEnter={over()} onClick={() => run(action)}>
      {icon}
      <span>{label}</span>
      {keysShown ? <kbd>{keysShown}</kbd> : null}
    </button>
  );
  return createPortal(
    <div ref={root} onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}>
      <div ref={box} className="cardmenu" role="menu" aria-label="Card actions" tabIndex={-1} style={place}>
        {many ? null : item(<PlusIcon />, 'New card', '', () => actions.add(card.id))}
        {many ? (
          <>
            {item(<GridIcon />, 'Merge into grid card', `${MOD}G`, () => actions.merge(ids), !canMerge(cards))}
            <hr />
          </>
        ) : null}
        {item(<CopyIcon />, `Duplicate${count}`, `${MOD}D`, () => actions.duplicate(ids))}
        <hr />
        {item(<CutIcon />, `Cut${count}`, `${MOD}X`, () => actions.cut(ids))}
        {item(<CopyIcon />, `Copy${count}`, `${MOD}C`, () => actions.copy(ids))}
        {item(<PasteIcon />, !many ? 'Paste' : lastNumber ? `Paste after card ${lastNumber}` : 'Paste after them', `${MOD}V`, () => actions.paste(last), !canPaste)}
        <hr />
        {item(<EyeIcon off={!allHidden} />, allHidden ? (many ? `Show ${cards.length} in video` : 'Show in video') : many ? `Hide ${cards.length} from video` : 'Hide from video', '', () => actions.toggleHidden(ids))}
        <hr />
        <div className="colors" onPointerEnter={over()}>
          <span className="noicon" />
          <span>Color</span>
          <CardColors project={project} chosen={sharedColor(cards)} onPick={(name) => actions.paint(ids, name)} />
        </div>
        <hr />
        {many || card.type === 'grid' ? null : (
          <>
            <button type="button" role="menuitem" className="item" data-sub aria-haspopup="dialog" aria-expanded={!!sub} onPointerEnter={over(true)} onClick={(e) => setSub({ focus: e.detail === 0 })}>
              <span className="noicon" />
              <span>Change template</span>
              <ChevronIcon />
            </button>
            <hr />
          </>
        )}
        {item(<TrashIcon />, `Delete${count}`, MAC ? '⌫' : 'Del', () => actions.remove(ids), false, 'danger')}
      </div>
      {sub ? (
        <div ref={fly} className="cardflyout" role="dialog" aria-label="Change template" style={flyPlace} onPointerEnter={over(true)}>
          <b>Change template</b>
          <RetypeGrid project={project} card={card} pics={pics} onPick={(id) => run(() => onRetype(card.id, id))} />
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

function RetypeGrid({ project, card, pics, onPick }: { project: Project; card: ProjectCard; pics: string[]; onPick: (id: string) => void }): React.JSX.Element {
  const blocks = card.blocks ?? templateBlocks(card.type);
  // a card whose blocks were changed is none of the templates
  const current = sameBlocks(blocks, templateBlocks(card.type)) ? card.type : '';
  return <TemplateGrid pics={pics} columns={COLUMNS} wide={project.format === '16:9'} current={current} onPick={onPick} />;
}

function EndMenu({ project, at, edit, onClose, end }: Props & { end: End }): React.JSX.Element {
  const { root, box, fly, place, sub, setSub, flyPlace, trigger, leave, over } = useFlyoutMenu(at, onClose);
  const keys = (e: React.KeyboardEvent): void => {
    e.stopPropagation();
    const focused = document.activeElement as HTMLElement | null;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (sub) {
        trigger()?.focus();
        setSub(null);
      } else leave();
    } else if (box.current?.contains(focused)) {
      const all = [...box.current.querySelectorAll<HTMLButtonElement>('button')];
      const i = all.indexOf(focused as HTMLButtonElement);
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (step) {
        e.preventDefault();
        all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length]?.focus();
      } else if (focused?.dataset.sub !== undefined && e.key === 'ArrowRight') {
        e.preventDefault();
        setSub({ focus: true });
      }
    }
  };
  const hidden = !!project[end].hidden;
  return createPortal(
    <div ref={root} onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}>
      <div ref={box} className="cardmenu" role="menu" aria-label={end === 'intro' ? 'Opening actions' : 'Closing actions'} tabIndex={-1} style={place}>
        <button type="button" role="menuitem" className="item" data-sub aria-haspopup="dialog" aria-expanded={!!sub} onPointerEnter={over(true)} onClick={(e) => setSub({ focus: e.detail === 0 })}>
          <span className="noicon" />
          <span>Change template</span>
          <ChevronIcon />
        </button>
        <hr />
        <button
          type="button"
          role="menuitem"
          className="item"
          onPointerEnter={over()}
          onClick={() => {
            leave();
            edit((d) => (d[end].hidden = !hidden));
          }}
        >
          <EyeIcon off={!hidden} />
          <span>{hidden ? 'Show in video' : 'Hide from video'}</span>
        </button>
      </div>
      {sub ? (
        <div ref={fly} className="cardflyout" role="dialog" aria-label="Change template" style={flyPlace} onPointerEnter={over(true)}>
          <b>Change template</b>
          <EndTemplates
            project={project}
            end={end}
            onPick={(change) => {
              leave();
              edit(change);
            }}
          />
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
