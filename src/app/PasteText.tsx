import { useContext, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { CARD_TYPES } from '../cards';
import { BLOCKS } from '../cards/blocks';
import { cardsFromText, draftCard, type DraftCard } from '../project/from-text';
import { cardSpec, type Project, type ProjectCard } from '../project/schema';
import { FieldContext } from './Fields';
import { faceThumb } from './thumbs';

export type PasteMode = 'add' | 'replace';

const MARKS: [string, string][] = [
  ['# Title', 'Forces a title and a new card'],
  ['- item', 'Checklist. Use 1. for numbers, [ ] for boxes'],
  ['58% label', 'Big number'],
  ['a, b, c', 'Chips, when the items are short'],
  ['---', 'Forces a new card'],
];

const STYLE_NOTE: Record<string, string> = { numbered: ' (numbered)', checkbox: ' (boxes)' };

const describe = (d: DraftCard): string =>
  d.blocks.map((k) => BLOCKS[k].label + (k === 'checklist' ? (STYLE_NOTE[d.data.listStyle as string] ?? '') : '')).join(' + ') +
  (d.part ? ` · ${d.part[0]} of ${d.part[1]}` : '');

/** Paste a text, see the cards it makes, then create them. */
export function PasteText({
  project,
  initial,
  onClose,
  onCreate,
}: {
  project: Project;
  initial: string;
  onClose: () => void;
  onCreate: (cards: ProjectCard[], mode: PasteMode) => void;
}): React.JSX.Element {
  const [text, setText] = useState(initial);
  const [mode, setMode] = useState<PasteMode>('add');
  const later = useDeferredValue(text);
  const drafts = useMemo(() => cardsFromText(later, project.format), [later, project.format]);
  const base = mode === 'add' ? project.cards.length : 0;
  const cards = useMemo(() => {
    const palettes = Object.keys(project.theme.palettes);
    return drafts.map((d, i) => draftCard(d, palettes, base + i));
  }, [drafts, base, project.theme.palettes]);
  const { urlOf } = useContext(FieldContext);
  const [pics, setPics] = useState<string[]>([]);
  const wide = project.format === '16:9';

  useEffect(() => {
    let live = true;
    // wait for a pause in the typing before drawing
    const timer = window.setTimeout(() => {
      void Promise.all(
        cards.map((c, i) => {
          const spec = cardSpec(project, c, urlOf);
          return faceThumb({
            type: c.type,
            blocks: c.blocks,
            format: project.format,
            data: spec.data,
            theme: spec.theme,
            fonts: project.fonts,
            brand: project.header.brand,
            footer: project.header.footer,
            index: base + i,
            total: base + cards.length,
            width: wide ? 520 : 372,
          });
        }),
      ).then((p) => live && setPics(p.map((x) => x.url)));
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [cards, project, urlOf, base, wide]);

  const n = cards.length;
  const many = `${n} card${n === 1 ? '' : 's'}`;

  return (
    <div className="modal">
      <div
        className="box paste"
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-title"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key !== 'Tab') return;
          // keep Tab inside the dialog
          const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), textarea')];
          const at = all.indexOf(document.activeElement as HTMLElement);
          e.preventDefault();
          all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
        }}
      >
        <header>
          <h3 id="paste-title">Paste text</h3>
          <button className="icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="paste-body">
          <div className="paste-in">
            <label htmlFor="paste-area">Your text</label>
            <textarea
              id="paste-area"
              autoFocus
              spellCheck={false}
              value={text}
              placeholder="Paste or type your text here."
              onChange={(e) => setText(e.target.value)}
            />
            <b>A short line becomes a title. Marks are optional.</b>
            <dl>
              {MARKS.map(([mark, what]) => (
                <div key={mark}>
                  <dt>
                    <code>{mark}</code>
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="paste-out">
            <b aria-live="polite">{n ? `Preview · ${many}` : 'Preview'}</b>
            {n ? (
              <ul className={wide ? 'wide' : ''}>
                {drafts.map((d, i) => (
                  <li key={i}>
                    {pics[i] ? <img src={pics[i]} alt="" /> : <i />}
                    <span>{CARD_TYPES[d.type].label}</span>
                    <small>{describe(d)}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Your cards show up here.</p>
            )}
          </div>
        </div>
        <footer>
          <small>
            {mode === 'replace' && project.cards.length
              ? `Removes your ${project.cards.length} current cards. Undo brings them back.`
              : 'Your words are only split, never rewritten. Opening and closing stay as they are.'}
          </small>
          <div className="seg" role="group" aria-label="Where the cards go">
            <button type="button" aria-pressed={mode === 'add'} onClick={() => setMode('add')}>
              Add at the end
            </button>
            <button type="button" aria-pressed={mode === 'replace'} onClick={() => setMode('replace')}>
              Replace all cards
            </button>
          </div>
          <button onClick={onClose}>Cancel</button>
          {/* the preview lags the typing by a moment: only what is on screen is created */}
          <button className="primary" disabled={!n || later !== text} onClick={() => onCreate(cards, mode)}>
            {n ? `Create ${many}` : 'Create cards'}
          </button>
        </footer>
      </div>
    </div>
  );
}
