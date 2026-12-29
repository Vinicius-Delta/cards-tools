/** The menus of the top bar, and the gallery of templates. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DECK_TEMPLATES, fromTemplate, type DeckTemplate } from '../project/deck-templates';
import { cardFace, faceThumb } from './thumbs';

export function NewMenu({ onBlank, onTemplates }: { onBlank: () => void; onTemplates: () => void }): React.JSX.Element {
  return (
    <TopMenu
      label="New"
      items={[
        { name: 'New blank', about: 'A blank project with two sample cards', pick: onBlank },
        { name: 'New from template…', about: 'Five ready-made outlines to fill in', pick: onTemplates },
      ]}
    />
  );
}

/** A button of the top bar that opens a short menu under it. */
export function TopMenu({ label, items: choices, disabled }: { label: string; items: { name: string; about: string; pick: () => void }[]; disabled?: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = (): HTMLButtonElement[] => [...(menu.current?.querySelectorAll('button') ?? [])];

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const outside = (e: PointerEvent): void => {
      const n = e.target as Node;
      if (!menu.current?.contains(n) && !button.current?.contains(n)) setOpen(false);
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [open]);

  const pick = (fn: () => void) => (): void => {
    setOpen(false);
    button.current?.focus();
    fn();
  };
  const at = button.current?.getBoundingClientRect();
  return (
    <>
      <button ref={button} className="newbutton" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
        {label}
        <svg viewBox="0 0 10 6" width="9" height="6" aria-hidden="true">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
      {open && !disabled && (
        <div
          ref={menu}
          className="addmenu newmenu"
          role="menu"
          style={{ left: at?.left, top: (at?.bottom ?? 0) + 6 }}
          onKeyDown={(e) => {
            const list = items();
            const i = list.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === 'Escape') {
              setOpen(false);
              button.current?.focus();
            } else if (e.key === 'ArrowDown') list[(i + 1) % list.length]?.focus();
            else if (e.key === 'ArrowUp') list[(i + list.length - 1) % list.length]?.focus();
            else if (e.key === 'Tab') return setOpen(false);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {choices.map((c) => (
            <button key={c.name} type="button" role="menuitem" onClick={pick(c.pick)}>
              {c.name}
              <small>{c.about}</small>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Small pictures of a template's cards, drawn as the video draws them. */
function Faces({ template }: { template: DeckTemplate }): React.JSX.Element {
  const project = useMemo(() => fromTemplate(template), [template]);
  const [pics, setPics] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void Promise.all(project.cards.map((c, i) => faceThumb({ ...cardFace(project, c.id, () => undefined, i), width: 144 }))).then((made) => live && setPics(made.map((p) => p.url)));
    return () => {
      live = false;
    };
  }, [project]);
  return (
    <span className="faces" aria-hidden="true">
      {project.cards.map((c, i) => (pics[i] ? <img key={c.id} src={pics[i]} alt="" /> : <i key={c.id} />))}
    </span>
  );
}

export function TemplateGallery({ onCancel, onCreate }: { onCancel: () => void; onCreate: (t: DeckTemplate) => void }): React.JSX.Element {
  const [chosen, setChosen] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const rows = (): HTMLButtonElement[] => [...(list.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])];
  useEffect(() => {
    const back = document.activeElement;
    rows()[0]?.focus();
    return () => {
      if (back instanceof HTMLElement) back.focus();
    };
  }, []);

  // modal: shortcuts of the app behind it must not act
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) return e.preventDefault();
    if (e.key === 'Escape') {
      e.preventDefault();
      return onCancel();
    }
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    const onRow = e.target instanceof HTMLElement && e.target.getAttribute('role') === 'radio';
    if (step && onRow) {
      e.preventDefault();
      const next = (chosen + step + DECK_TEMPLATES.length) % DECK_TEMPLATES.length;
      setChosen(next);
      rows()[next]?.focus();
    } else if (e.key === 'Enter' && onRow) {
      e.preventDefault();
      onCreate(DECK_TEMPLATES[chosen]);
    }
  };
  useEffect(() => {
    const fn = (e: KeyboardEvent): void => keys.current(e);
    window.addEventListener('keydown', fn, true);
    return () => window.removeEventListener('keydown', fn, true);
  }, []);

  return createPortal(
    <div className="modal" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="box templates" role="dialog" aria-modal="true" aria-label="New from template">
        <header>
          <h3>New from template</h3>
          <button type="button" className="close" aria-label="Close" onClick={onCancel}>
            ✕
          </button>
        </header>
        <div className="templatelist" role="radiogroup" aria-label="Template" ref={list}>
          {DECK_TEMPLATES.map((t, i) => (
            <button key={t.name} type="button" role="radio" aria-checked={chosen === i} tabIndex={chosen === i ? 0 : -1} onClick={() => setChosen(i)} onDoubleClick={() => onCreate(t)}>
              <span className="words">
                <b>{t.name}</b>
                <span>{t.about}</span>
                <small>
                  {t.theme} theme · {t.cards.length} cards
                </small>
              </span>
              <Faces template={t} />
            </button>
          ))}
        </div>
        <footer>
          <small>Each template comes with its own theme; change it any time in Design.</small>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={() => onCreate(DECK_TEMPLATES[chosen])}>
            Create
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
