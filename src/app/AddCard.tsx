import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getCardType, templateBlocks } from '../cards';
import type { Project } from '../project/schema';
import { coverAccent } from '../project/schema';
import { FieldContext } from './Fields';
import { TEMPLATE_LIST, TemplateGrid, useTemplatePics } from './TemplateGrid';

export const PASTE_KEYS = navigator.platform.startsWith('Mac') ? '⌘V' : 'Ctrl+V';

/**
 * "+ Add card": a popover with one thumbnail per template, drawn in the theme's colors. The card is
 * added with the color of the thumbnail that was picked. The arrow beside it offers the other way
 * in: several cards at once, from a text or from pictures.
 */
export function AddCard({
  project,
  at,
  onAdd,
  onFromText,
  onFromImages,
  onFromPptx,
}: {
  project: Project;
  at: number;
  onAdd: (typeId: string, palette: string) => void;
  onFromText: () => void;
  onFromImages: () => void;
  onFromPptx: () => void;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<{ left: number; bottom: number; focus: boolean } | null>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const byKeyboard = useRef(false);

  const close = (refocus: boolean): void => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  return (
    <div className="addsplit">
      <button
        ref={button}
        type="button"
        className="addcard"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e) => {
          byKeyboard.current = e.detail === 0;
          setMenu(null);
          setOpen(!open);
        }}
      >
        + Add card
      </button>
      <button
        ref={arrow}
        type="button"
        className="addmore"
        aria-label="More ways to add"
        title={`More ways to add (${PASTE_KEYS} turns copied text into cards)`}
        aria-haspopup="menu"
        aria-expanded={!!menu}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setOpen(false);
          setMenu(menu ? null : { left: Math.max(8, r.right - 200), bottom: window.innerHeight - r.top + 6, focus: e.detail === 0 });
        }}
      >
        ▾
      </button>
      {menu ? (
        <AddMenu
          place={menu}
          arrow={arrow}
          onClose={(refocus) => {
            setMenu(null);
            if (refocus) arrow.current?.focus();
          }}
          onOne={(byKey) => {
            setMenu(null);
            byKeyboard.current = byKey;
            setOpen(true);
          }}
          onFromText={() => {
            setMenu(null);
            onFromText();
          }}
          onFromImages={() => {
            setMenu(null);
            onFromImages();
          }}
          onFromPptx={() => {
            setMenu(null);
            onFromPptx();
          }}
        />
      ) : null}
      {open ? <Gallery project={project} at={at} button={button} focus={byKeyboard.current} onAdd={onAdd} onClose={close} /> : null}
    </div>
  );
}

function AddMenu({
  place,
  arrow,
  onClose,
  onOne,
  onFromText,
  onFromImages,
  onFromPptx,
}: {
  place: { left: number; bottom: number; focus: boolean };
  arrow: React.RefObject<HTMLButtonElement | null>;
  onClose: (refocus: boolean) => void;
  onOne: (byKeyboard: boolean) => void;
  onFromText: () => void;
  onFromImages: () => void;
  onFromPptx: () => void;
}): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (place.focus) box.current?.querySelector('button')?.focus();
  }, [place.focus]);

  useEffect(() => {
    const outside = (e: PointerEvent): void => {
      const n = e.target as Node;
      if (!box.current?.contains(n) && !arrow.current?.contains(n)) close.current(false);
    };
    const away = (): void => close.current(false);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', away);
    // pasting with the menu open goes straight to the dialog
    window.addEventListener('paste', away);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', away);
      window.removeEventListener('paste', away);
    };
  }, [arrow]);

  return (
    <div
      ref={box}
      className="addmenu"
      role="menu"
      style={{ left: place.left, bottom: place.bottom }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose(true);
        const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const all = [...e.currentTarget.querySelectorAll('button')];
        all[(all.indexOf(document.activeElement as HTMLButtonElement) + d + all.length) % all.length]?.focus();
      }}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (next && !e.currentTarget.contains(next) && next !== arrow.current) onClose(false);
      }}
    >
      <button type="button" role="menuitem" onClick={(e) => onOne(e.detail === 0)}>
        One card
        <small>Pick a template</small>
      </button>
      <button type="button" role="menuitem" onClick={onFromText}>
        From text…
        <small>
          Several cards at once · <kbd>{PASTE_KEYS}</kbd>
        </small>
      </button>
      <button type="button" role="menuitem" onClick={onFromImages}>
        From images…
        <small>One card per picture</small>
      </button>
      <button type="button" role="menuitem" onClick={onFromPptx}>
        From PowerPoint…
        <small>One card per slide</small>
      </button>
    </div>
  );
}

function Gallery({
  project,
  at,
  button,
  focus,
  onAdd,
  onClose,
}: {
  project: Project;
  at: number;
  button: React.RefObject<HTMLButtonElement | null>;
  focus: boolean;
  onAdd: (typeId: string, palette: string) => void;
  onClose: (refocus: boolean) => void;
}): React.JSX.Element {
  const [place, setPlace] = useState({ left: 0, bottom: 0 });
  const pop = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const { pics, paletteFor } = useNewCardPics(project, at);

  useLayoutEffect(() => {
    if (!button.current) return;
    const r = (button.current.parentElement ?? button.current).getBoundingClientRect();
    setPlace({ left: r.right + 18, bottom: Math.max(10, window.innerHeight - r.bottom - 12) });
    if (focus) pop.current?.querySelector('button')?.focus();
  }, [button, focus]);

  useEffect(() => {
    const outside = (e: PointerEvent): void => {
      const n = e.target as Node;
      if (!pop.current?.contains(n) && !button.current?.contains(n)) close.current(false);
    };
    const resize = (): void => close.current(false);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', resize);
    };
  }, [button]);

  return (
    <div
      ref={pop}
      className="gallery"
      role="dialog"
      aria-label="Add a card"
      style={place}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose(true);
      }}
      onBlur={(e) => {
        // tabbing out of the gallery closes it
        const next = e.relatedTarget as Node | null;
        if (next && !e.currentTarget.contains(next) && next !== button.current) onClose(false);
      }}
    >
      <b>Add card</b>
      <TemplateGrid
        pics={pics}
        wide={project.format === '16:9'}
        onPick={(id, i) => {
          onClose(false);
          onAdd(TEMPLATE_LIST[i].id, paletteFor(i));
        }}
      />
    </div>
  );
}

/** Each template as a new card at position `at` would look, with the color it would get. */
function useNewCardPics(project: Project, at: number): { pics: string[]; paletteFor: (i: number) => string } {
  const { urlOf } = useContext(FieldContext);
  const names = Object.keys(project.theme.palettes);
  const paletteFor = (i: number): string => names[i % names.length];
  const pics = useTemplatePics(
    (id, i) => ({
      type: id,
      blocks: templateBlocks(id),
      format: project.format,
      data: {
        ...(getCardType(id).defaults as Record<string, unknown>),
        ...(id === 'cover' ? { accent: coverAccent(project, paletteFor(i)) } : null),
      },
      theme: project.theme.palettes[paletteFor(i)],
      fonts: project.fonts,
      brand: project.header.brand,
      footer: project.header.footer,
      index: at,
      total: project.cards.length + 1,
    }),
    [project, at, urlOf],
  );
  return { pics, paletteFor };
}
