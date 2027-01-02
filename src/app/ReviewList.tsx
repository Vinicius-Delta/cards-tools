/** "Before you export": the cards that are hard to read somewhere, checked as the project changes. */
import { useEffect, useId, useRef, useState } from 'react';
import type { Project } from '../project/schema';
import { shownCards } from '../project/schema';
import { cardNumber } from './MultiPanel';
import { reviewCard, warningText, type ReviewInput, type Warning } from './review';
import { cardFace } from './thumbs';

export type Warned = Record<string, Warning[]>;

const idle = (): Promise<void> => new Promise((done) => void requestIdleCallback(() => done(), { timeout: 600 }));

/** The warnings of the cards in the video, by card id: one card at a time, when the window has nothing else to do. */
export function useReview(project: Project, urlOf: (asset: string) => string | undefined): Warned {
  const [warned, setWarned] = useState<Warned>({});
  const known = useRef(new Map<string, Warning[]>());
  useEffect(() => {
    let live = true;
    const handle = window.setTimeout(() => {
      void (async () => {
        const out: Warned = {};
        for (const card of shownCards(project)) {
          const face = cardFace(project, card.id, urlOf, project.cards.indexOf(card));
          const input: ReviewInput = { type: face.type, blocks: face.blocks, data: face.data, theme: face.theme, fonts: face.fonts, format: face.format };
          const key = JSON.stringify(input);
          let found = known.current.get(key);
          if (!found) {
            await idle();
            if (!live) return;
            found = await reviewCard(input).catch(() => []);
            if (known.current.size > 300) known.current.clear();
            known.current.set(key, found);
          }
          if (found.length) out[card.id] = found;
        }
        if (live) setWarned((now) => (JSON.stringify(now) === JSON.stringify(out) ? now : out));
      })();
    }, 900);
    return () => {
      live = false;
      window.clearTimeout(handle);
    };
  }, [project, urlOf]);
  return warned;
}

export function ReviewList({ project, warned, onOpen }: { project: Project; warned: Warned; onOpen: (id: string) => void }): React.JSX.Element | null {
  const [open, setOpen] = useState(false);
  const list = useId();
  const cards = shownCards(project).filter((c) => warned[c.id]);
  if (!cards.length) return null;
  const count = cards.reduce((n, c) => n + warned[c.id].length, 0);
  return (
    <section className="review" aria-label="Before you export">
      <button type="button" className="fold" aria-expanded={open} aria-controls={list} onClick={() => setOpen(!open)}>
        <b>Before you export</b>
        <span>
          {count} {count === 1 ? 'warning' : 'warnings'}
        </span>
        <i aria-hidden="true" />
      </button>
      <div id={list} hidden={!open}>
        <ul>
          {cards.map((c) => (
            <li key={c.id}>
              {warned[c.id].map((w) => (
                <div key={w.kind}>
                  <b>
                    Card {cardNumber(project, c.id)} · {w.kind}
                  </b>
                  <p>{warningText(w)}</p>
                </div>
              ))}
              <button type="button" onClick={() => onOpen(c.id)}>
                Go to card
              </button>
            </li>
          ))}
        </ul>
        <small>A warning never blocks the export. It measures reading, not taste.</small>
      </div>
    </section>
  );
}
