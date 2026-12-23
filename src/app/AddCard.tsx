import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getCardType, templateBlocks } from '../cards';
import type { Project } from '../project/schema';
import { FieldContext } from './Fields';
import { TEMPLATE_LIST, TemplateGrid, useTemplatePics } from './TemplateGrid';

/**
 * "+ Add card": a popover with one thumbnail per template, drawn in the theme's colors. The card is
 * added with the color of the thumbnail that was picked.
 */
export function AddCard({ project, at, onAdd }: { project: Project; at: number; onAdd: (typeId: string, palette: string) => void }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const byKeyboard = useRef(false);

  const close = (refocus: boolean): void => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="addcard"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e) => {
          byKeyboard.current = e.detail === 0;
          setOpen(!open);
        }}
      >
        + Add card
      </button>
      {open ? <Gallery project={project} at={at} button={button} focus={byKeyboard.current} onAdd={onAdd} onClose={close} /> : null}
    </>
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
  const { urlOf } = useContext(FieldContext);
  const names = Object.keys(project.theme.palettes);
  const paletteFor = (i: number): string => names[i % names.length];
  const pics = useTemplatePics(
    (id, i) => ({
      type: id,
      blocks: templateBlocks(id),
      format: project.format,
      data: getCardType(id).defaults as Record<string, unknown>,
      theme: project.theme.palettes[paletteFor(i)],
      fonts: project.fonts,
      brand: project.header.brand,
      index: at,
      total: project.cards.length + 1,
    }),
    [project, at, urlOf],
  );

  useLayoutEffect(() => {
    if (!button.current) return;
    const r = button.current.getBoundingClientRect();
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
