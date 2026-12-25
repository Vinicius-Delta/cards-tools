/** Right-click on a card, in the list or the grid: what can be done with it, its color and its template. */
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sameBlocks, templateBlocks } from '../cards';
import { retype } from '../project/retype';
import type { Project, ProjectCard } from '../project/schema';
import { useNewCardPics } from './AddCard';
import { FieldContext } from './Fields';
import { ChevronIcon, CopyIcon, CutIcon, EyeIcon, PasteIcon, PlusIcon, TrashIcon } from './icons';
import type { Edit } from './Panels';
import { retypedFace, TEMPLATE_LIST, TemplateGrid, useTemplatePics } from './TemplateGrid';
import { CardColors } from './ThemeColors';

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

export interface CardActions {
  add: (typeId: string, palette: string, afterId: string) => void;
  duplicate: (id: string) => void;
  cut: (id: string) => void;
  copy: (id: string) => void;
  paste: (afterId: string) => void;
  toggleHidden: (id: string) => void;
  remove: (id: string) => void;
}

interface Props {
  project: Project;
  at: MenuAt;
  edit: Edit;
  canPaste: boolean;
  actions: CardActions;
  onRetype: (cardId: string, typeId: string) => void;
  onClose: () => void;
}

export function CardMenu(props: Props): React.JSX.Element | null {
  // the card can go away under the menu (undo)
  const card = props.project.cards.find((c) => c.id === props.at.cardId);
  return card ? <Menu key={`${props.at.cardId} ${props.at.x} ${props.at.y}`} {...props} card={card} /> : null;
}

/** The templates that open beside the menu: for a new card, or for this one. */
type Sub = 'add' | 'retype';

function Menu({ project, card, at, edit, canPaste, actions, onRetype, onClose }: Props & { card: ProjectCard }): React.JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const fly = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<React.CSSProperties>({ left: at.x, top: 0, visibility: 'hidden' });
  const [sub, setSub] = useState<{ which: Sub; focus: boolean } | null>(null);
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

  const trigger = (which: Sub): HTMLButtonElement | null => box.current?.querySelector(`[data-sub="${which}"]`) ?? null;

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
      const t = trigger(sub.which)!.getBoundingClientRect();
      const right = m.right + 4;
      const left = right + el.offsetWidth <= window.innerWidth - 8 ? right : Math.max(8, m.left - el.offsetWidth - 4);
      setFlyPlace({ left, top: Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, t.top - 44)) });
    };
    fit();
    const grown = new ResizeObserver(fit);
    grown.observe(el);
    return () => grown.disconnect();
  }, [sub?.which, place]);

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
  const run = (action: () => void): void => {
    leave();
    action();
  };
  /** The pointer on an item: its templates open, or those of another leave after a moment. */
  const over = (which?: Sub) => (): void => {
    window.clearTimeout(closing.current);
    if (which) setSub((s) => (s?.which === which ? s : { which, focus: false }));
    else closing.current = window.setTimeout(() => setSub(null), 250);
  };

  const shortcut = (e: React.KeyboardEvent): (() => void) | null => {
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'd') return () => actions.duplicate(card.id);
      if (k === 'x') return () => actions.cut(card.id);
      if (k === 'c') return () => actions.copy(card.id);
      if (k === 'v' && canPaste) return () => actions.paste(card.id);
      return null;
    }
    return e.key === 'Delete' || (MAC && e.key === 'Backspace') ? () => actions.remove(card.id) : null;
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
        trigger(sub.which)?.focus();
        setSub(null);
      } else leave();
    } else if (box.current?.contains(focused)) {
      const all = [...box.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const i = all.indexOf(focused as HTMLButtonElement);
      const swatch = !!focused?.closest('.bigswatches');
      const which = focused?.dataset.sub as Sub | undefined;
      const step = e.key === 'ArrowDown' || (swatch && e.key === 'ArrowRight') ? 1 : e.key === 'ArrowUp' || (swatch && e.key === 'ArrowLeft') ? -1 : 0;
      if (step) {
        e.preventDefault();
        all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length]?.focus();
      } else if (which && e.key === 'ArrowRight') {
        e.preventDefault();
        setSub({ which, focus: true });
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
  const opener = (which: Sub, icon: React.ReactNode, label: string): React.JSX.Element => (
    <button
      type="button"
      role="menuitem"
      className="item"
      data-sub={which}
      aria-haspopup="dialog"
      aria-expanded={sub?.which === which}
      onPointerEnter={over(which)}
      onClick={(e) => setSub({ which, focus: e.detail === 0 })}
    >
      {icon}
      <span>{label}</span>
      {which === 'retype' ? <ChevronIcon /> : null}
    </button>
  );

  return createPortal(
    <div ref={root} onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}>
      <div ref={box} className="cardmenu" role="menu" aria-label="Card actions" tabIndex={-1} style={place}>
        {opener('add', <PlusIcon />, 'New card…')}
        {item(<CopyIcon />, 'Duplicate', `${MOD}D`, () => actions.duplicate(card.id))}
        <hr />
        {item(<CutIcon />, 'Cut', `${MOD}X`, () => actions.cut(card.id))}
        {item(<CopyIcon />, 'Copy', `${MOD}C`, () => actions.copy(card.id))}
        {item(<PasteIcon />, 'Paste', `${MOD}V`, () => actions.paste(card.id), !canPaste)}
        <hr />
        {item(<EyeIcon off={!card.hidden} />, card.hidden ? 'Show in video' : 'Hide from video', '', () => actions.toggleHidden(card.id))}
        <hr />
        <div className="colors" onPointerEnter={over()}>
          <b>Color</b>
          <CardColors
            project={project}
            chosen={card.palette}
            onPick={(name) =>
              edit((d) => {
                const c = d.cards.find((x) => x.id === card.id);
                if (c) c.palette = name;
              })
            }
          />
        </div>
        <hr />
        {opener('retype', <span className="noicon" />, 'Change template')}
        <hr />
        {item(<TrashIcon />, 'Delete', MAC ? '⌫' : 'Del', () => actions.remove(card.id), false, 'danger')}
      </div>
      {sub ? (
        <div ref={fly} className="cardflyout" role="dialog" aria-label={sub.which === 'add' ? 'Add a card' : 'Change template'} style={flyPlace} onPointerEnter={() => window.clearTimeout(closing.current)}>
          <b>{sub.which === 'add' ? 'Add card' : 'Change template'}</b>
          {sub.which === 'add' ? (
            <NewGrid project={project} after={card.id} onPick={(id, palette) => run(() => actions.add(id, palette, card.id))} />
          ) : (
            <RetypeGrid project={project} card={card} onPick={(id) => run(() => onRetype(card.id, id))} />
          )}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

function NewGrid({ project, after, onPick }: { project: Project; after: string; onPick: (id: string, palette: string) => void }): React.JSX.Element {
  const { pics, paletteFor } = useNewCardPics(project, project.cards.findIndex((c) => c.id === after) + 1);
  return <TemplateGrid pics={pics} wide={project.format === '16:9'} onPick={(_, i) => onPick(TEMPLATE_LIST[i].id, paletteFor(i))} />;
}

function RetypeGrid({ project, card, onPick }: { project: Project; card: ProjectCard; onPick: (id: string) => void }): React.JSX.Element {
  const { urlOf } = useContext(FieldContext);
  const pics = useTemplatePics((id) => retypedFace(project, card, retype(card, id).card, urlOf), [project, card.id]);
  const blocks = card.blocks ?? templateBlocks(card.type);
  // a card whose blocks were changed is none of the templates
  const current = sameBlocks(blocks, templateBlocks(card.type)) ? card.type : '';
  return <TemplateGrid pics={pics} wide={project.format === '16:9'} current={current} onPick={onPick} />;
}
