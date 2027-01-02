/** Template thumbnails with their names, as in "Add card" and the card's right-click menu. */
import { useContext, useEffect, useState } from 'react';
import { CARD_TYPES } from '../cards';
import type { Project, ProjectCard } from '../project/schema';
import { breathe } from './breathe';
import { FieldContext } from './Fields';
import { cardFace, faceThumb, type FaceInput } from './thumbs';

/** The templates in the order they are offered. */
export const TEMPLATE_LIST = ['blank', 'statement', 'poster', 'device-mock', 'full-image', 'collectible', 'chart', 'checklist', 'before-after', 'stat', 'image', 'cover', 'chips', 'badge', 'board'].map((id) => CARD_TYPES[id]);

/**
 * One picture per template, redrawn whenever `key` changes. `input` says what to draw for each; the
 * old pictures stay up until the new ones are ready.
 */
export function useTemplatePics(input: (id: string, index: number) => FaceInput, key: unknown[], wanted = true): string[] {
  const [pics, setPics] = useState<string[]>([]);
  const { urlOf } = useContext(FieldContext);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void (async () => {
      const urls: string[] = [];
      // one card at a time: all of them in one go would hold the window still until the last
      for (const [i, t] of TEMPLATE_LIST.entries()) {
        urls.push((await faceThumb(input(t.id, i))).url);
        await breathe();
        if (!live) return;
      }
      setPics(urls);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...key, urlOf]);
  return pics;
}

export function TemplateGrid({
  pics,
  wide,
  current,
  columns = 3,
  onPick,
}: {
  pics: string[];
  wide: boolean;
  /** The template the card has now. */
  current?: string;
  /** How many the styles put in a row, for the arrow keys. */
  columns?: number;
  onPick: (id: string, index: number) => void;
}): React.JSX.Element {
  return (
    <div
      className={`tgrid ${wide ? 'wide' : ''}`}
      onKeyDown={(e) => {
        const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key];
        if (!d) return;
        e.preventDefault();
        const all = [...e.currentTarget.querySelectorAll('button')];
        all[all.indexOf(document.activeElement as HTMLButtonElement) + d]?.focus();
      }}
    >
      {TEMPLATE_LIST.map((t, i) => (
        <button key={t.id} type="button" aria-pressed={current === undefined ? undefined : current === t.id} onClick={() => onPick(t.id, i)}>
          {pics[i] ? <img src={pics[i]} alt="" /> : <i />}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The card as it would look with template `typeId`, from what it holds. */
export function retypedFace(project: Project, card: ProjectCard, change: ProjectCard, urlOf: (a: string) => string | undefined): FaceInput {
  const position = project.cards.findIndex((c) => c.id === card.id);
  const cards = project.cards.map((c) => (c.id === card.id ? change : c));
  return cardFace({ ...project, cards }, card.id, urlOf, position);
}
