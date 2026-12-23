import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CARD_TYPES } from '../cards';
import type { Project } from '../project/schema';
import { FieldContext } from './Fields';
import { faceThumb } from './thumbs';

/**
 * "+ Add card": a small popover with one thumbnail per card type, drawn in the theme's colors. The
 * card is added with the color of the thumbnail that was picked.
 */
export function AddCard({ project, at, onAdd }: { project: Project; at: number; onAdd: (typeId: string, palette: string) => void }): React.JSX.Element {
  const { urlOf } = useContext(FieldContext);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ left: 0, bottom: 0 });
  const [pics, setPics] = useState<string[]>([]);
  const [tip, setTip] = useState<{ name: string; x: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const byKeyboard = useRef(false);
  const types = Object.values(CARD_TYPES);
  const names = Object.keys(project.theme.palettes);
  const paletteFor = (i: number): string => names[i % names.length];

  const close = (refocus: boolean): void => {
    setOpen(false);
    setTip(null);
    if (refocus) button.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    setPlace({ left: r.right + 18, bottom: Math.max(10, window.innerHeight - r.bottom - 12) });
    if (byKeyboard.current) pop.current?.querySelector('button')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void Promise.all(
      types.map((t, i) =>
        faceThumb({
          type: t.id,
          data: t.defaults as Record<string, unknown>,
          theme: project.theme.palettes[paletteFor(i)],
          fonts: project.fonts,
          brand: project.header.brand,
          index: at,
          total: project.cards.length + 1,
        }),
      ),
    ).then((p) => live && setPics(p.map((x) => x.url)));
    const outside = (e: PointerEvent): void => {
      const n = e.target as Node;
      if (!pop.current?.contains(n) && !button.current?.contains(n)) close(false);
    };
    const resize = (): void => close(false);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', resize);
    return () => {
      live = false;
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', resize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project, at, urlOf]);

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
          if (open) close(false);
          else setOpen(true);
        }}
      >
        + Add card
      </button>
      {open ? (
        <div
          ref={pop}
          className="gallery"
          role="dialog"
          aria-label="Add a card"
          style={place}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close(true);
          }}
          onBlur={(e) => {
            // tabbing out of the gallery closes it
            const next = e.relatedTarget as Node | null;
            if (next && !e.currentTarget.contains(next) && next !== button.current) close(false);
          }}
        >
          {tip ? (
            <span className="tip" style={{ left: tip.x }}>
              {tip.name}
            </span>
          ) : null}
          {types.map((t, i) => (
            <button
              key={t.id}
              type="button"
              aria-label={t.label}
              onMouseEnter={(e) => setTip({ name: t.label, x: e.currentTarget.offsetLeft + e.currentTarget.offsetWidth / 2 })}
              onMouseLeave={() => setTip(null)}
              onFocus={(e) => setTip({ name: t.label, x: e.currentTarget.offsetLeft + e.currentTarget.offsetWidth / 2 })}
              onBlur={() => setTip(null)}
              onClick={() => {
                close(false);
                onAdd(t.id, paletteFor(i));
              }}
            >
              {pics[i] ? <img src={pics[i]} alt="" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
