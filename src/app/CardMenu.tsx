/** Right-click on a card in the list: its color, then its template. */
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sameBlocks, templateBlocks } from '../cards';
import { retype } from '../project/retype';
import type { Project, ProjectCard } from '../project/schema';
import { FieldContext } from './Fields';
import type { Edit } from './Panels';
import { retypedFace, TemplateGrid, useTemplatePics } from './TemplateGrid';
import { letterOf, Swatch } from './ThemeColors';

export interface MenuAt {
  cardId: string;
  x: number;
  y: number;
  anchor: HTMLElement;
}

/** Distance from the menu's top to the middle of its color row. */
const COLOR_ROW = 74;

interface Props {
  project: Project;
  at: MenuAt;
  edit: Edit;
  onRetype: (cardId: string, typeId: string) => void;
  onClose: () => void;
}

export function CardMenu(props: Props): React.JSX.Element | null {
  // the card can go away under the menu (undo)
  const card = props.project.cards.find((c) => c.id === props.at.cardId);
  return card ? <Menu {...props} card={card} /> : null;
}

function Menu({ project, card, at, edit, onRetype, onClose }: Props & { card: ProjectCard }): React.JSX.Element {
  const { urlOf } = useContext(FieldContext);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<React.CSSProperties>({ left: at.x, top: 0, visibility: 'hidden' });
  const close = useRef(onClose);
  close.current = onClose;
  const pics = useTemplatePics((id) => retypedFace(project, card, retype(card, id).card, urlOf), [project, at.cardId]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = (): void => {
      // the color row opens under the pointer, as far as the window allows
      const top = Math.max(54, Math.min(window.innerHeight - el.offsetHeight - 8, at.y - COLOR_ROW));
      const left = Math.min(at.x + 24, window.innerWidth - el.offsetWidth - 8);
      setPlace({ left, top });
    };
    fit();
    const grown = new ResizeObserver(fit);
    grown.observe(el);
    return () => grown.disconnect();
  }, [at]);

  useEffect(() => {
    if (place.visibility !== 'hidden' && !box.current?.contains(document.activeElement)) box.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }, [place]);

  useEffect(() => {
    const outside = (e: PointerEvent): void => {
      if (!box.current?.contains(e.target as Node)) close.current();
    };
    const resize = (): void => close.current();
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const blocks = card.blocks ?? templateBlocks(card.type);
  // a card whose blocks were changed is none of the templates
  const current = sameBlocks(blocks, templateBlocks(card.type)) ? card.type : '';
  return createPortal(
    <div
      ref={box}
      className="cardmenu"
      role="dialog"
      aria-label="Card color and template"
      style={place}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          onClose();
          at.anchor.focus();
        }
      }}
    >
      <b>Color</b>
      <div className="bigswatches" role="group" aria-label="Card color">
        {Object.entries(project.theme.palettes).map(([name, p]) => (
          <button
            key={name}
            type="button"
            aria-pressed={card.palette === name}
            aria-label={`Color ${letterOf(project, name)}`}
            onClick={() =>
              edit((d) => {
                const c = d.cards.find((x) => x.id === card.id);
                if (c) c.palette = name;
              })
            }
          >
            <Swatch palette={p} letter={letterOf(project, name)} />
          </button>
        ))}
      </div>
      <b className="next">Change template</b>
      <TemplateGrid
        pics={pics}
        wide={project.format === '16:9'}
        current={current}
        onPick={(id) => {
          onClose();
          onRetype(card.id, id);
        }}
      />
    </div>,
    document.body,
  );
}
