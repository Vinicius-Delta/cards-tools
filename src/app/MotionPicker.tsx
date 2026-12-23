/** How cards arrive, for the whole deck: a button that opens one small picture per motion. */
import { useContext, useEffect, useState } from 'react';
import { TRANSITIONS, type TransitionKind } from '../engine/types';
import { shownCards, type Project, type ProjectCard } from '../project/schema';
import { FieldContext } from './Fields';
import { Popover, usePopover } from './Popover';
import { cardFace, faceThumb } from './thumbs';

const LABELS: Record<TransitionKind, string> = { swipe: 'Swipe', flip: 'Flip', deal: 'Deal', rise: 'Rise' };

const ARROWS: Record<TransitionKind, string> = {
  swipe: 'M50 68H16M22 63l-6 5 6 5',
  flip: 'M12 66c10 9 24 9 34 0M46 73v-7h-7',
  deal: 'M52 74c-10 0-20-4-24-14M23 66l5-6 5 5',
  rise: 'M29 73V59M23 65l6-6 6 6',
};

function MotionTile({ motion, card }: { motion: TransitionKind; card: string }): React.JSX.Element {
  return (
    <span className={`mtile ${motion}`} aria-hidden="true">
      {card ? (
        <>
          {motion === 'swipe' ? (
            <>
              <img className="ghost2" src={card} alt="" />
              <img className="ghost1" src={card} alt="" />
            </>
          ) : null}
          <img src={card} alt="" />
        </>
      ) : null}
      <svg viewBox="0 0 58 77" fill="none" stroke="#2b2a27" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d={ARROWS[motion]} />
      </svg>
    </span>
  );
}

export function MotionPicker({ project, card, onPick }: { project: Project; card: ProjectCard | null; onPick: (m: TransitionKind) => void }): React.JSX.Element {
  const pop = usePopover();
  const { urlOf } = useContext(FieldContext);
  const [pic, setPic] = useState('');
  const [tip, setTip] = useState<{ name: string; x: number } | null>(null);
  // the pictures show a card of this deck
  const sample = card ?? shownCards(project)[0] ?? project.cards[0];

  useEffect(() => {
    if (!sample) return;
    let live = true;
    const position = project.cards.findIndex((c) => c.id === sample.id);
    void faceThumb(cardFace(project, sample.id, urlOf, position)).then((p) => live && setPic(p.url));
    return () => {
      live = false;
    };
  }, [project, sample, urlOf]);

  const show = (m: TransitionKind) => (e: React.SyntheticEvent<HTMLElement>) => setTip({ name: LABELS[m], x: e.currentTarget.offsetLeft + e.currentTarget.offsetWidth / 2 });
  return (
    <>
      <div className="row">
        <span>Cards arrive by</span>
        <button type="button" className="picker themepick motionpick" aria-haspopup="dialog" aria-expanded={pop.open?.id === 'motion'} onClick={(e) => pop.toggle('motion', e)}>
          <MotionTile motion={project.transition} card={pic} />
          {LABELS[project.transition]}
          <i aria-hidden="true">⌄</i>
        </button>
      </div>
      <small className="hint">
        {project.intro.hidden ? 'The video starts with the first card in place.' : 'The first card always flips in from the opening.'}
      </small>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label="Motion" className="themes motions" focus={pop.open.focus} onClose={pop.close}>
          {tip ? (
            <span className="tip" style={{ left: tip.x }}>
              {tip.name}
            </span>
          ) : null}
          {TRANSITIONS.map((m) => (
            <button
              key={m}
              type="button"
              aria-label={LABELS[m]}
              aria-pressed={m === project.transition}
              data-autofocus={m === project.transition || undefined}
              onMouseEnter={show(m)}
              onMouseLeave={() => setTip(null)}
              onFocus={show(m)}
              onBlur={() => setTip(null)}
              onClick={() => {
                pop.close(true);
                setTip(null);
                onPick(m);
              }}
            >
              <MotionTile motion={m} card={pic} />
            </button>
          ))}
        </Popover>
      ) : null}
    </>
  );
}
