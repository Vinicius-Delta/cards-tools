/** The two pictures of a "Before / after" opening: dropped or chosen here, or taken from a card. */
import { useContext, useState } from 'react';
import { templateBlocks } from '../cards';
import { sideFraming, type Side } from '../cards/framing';
import type { Project, ProjectCard } from '../project/schema';
import { DropZone } from './DropZone';
import { FieldContext } from './Fields';
import { cardSummary, type Edit } from './Panels';

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A card that shows a before and after of its own, with a picture in it. */
const hasPictures = (c: ProjectCard): boolean => !!(c.blocks ?? templateBlocks(c.type))?.includes('compare') && !!(c.data.compareBefore || c.data.compareAfter);

export function OpeningPictures({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const [listing, setListing] = useState(false);
  const { before = '', after = '' } = project.intro;
  const from = project.cards.filter(hasPictures);

  // two files at once fill both, in order; either way it is one step to undo
  const add = async (side: Side, files: File[]): Promise<void> => {
    const sides: Side[] = files.length > 1 ? ['Before', 'After'] : [side];
    const names = await Promise.all(sides.map((_, i) => ctx.addImage(files[i]))).catch(() => null);
    if (names) edit((d) => names.forEach((name, i) => put(d, sides[i], name)));
  };
  const put = (d: Project, side: Side, name: string): void => {
    const key = side === 'Before' ? 'before' : 'after';
    d.intro[key] = name || undefined;
    delete d.intro[`${key}Frame`];
  };
  /** The card's pictures, each framed as on the card. */
  const take = (c: ProjectCard): void => {
    setListing(false);
    edit((d) => {
      (['Before', 'After'] as const).forEach((side) => {
        put(d, side, text(c.data[`compare${side}`]));
        const framed = sideFraming(c.data, side);
        if (framed) d.intro[side === 'Before' ? 'beforeFrame' : 'afterFrame'] = { fit: framed.fit, zoom: framed.zoom, x: framed.x, y: framed.y };
      });
    });
  };

  const slot = (side: Side, value: string): React.JSX.Element => {
    const url = value ? ctx.urlOf(value) : undefined;
    return (
      <DropZone title={side} hint={value && !url ? 'Missing file' : 'Drop a picture'} choose="Choose file…" multiple onFiles={(f) => void add(side, f)}>
        {url
          ? (choose) => (
              <>
                <div className="shot">
                  <img src={url} alt={`${side} picture`} />
                  <b>{side}</b>
                  <button type="button" aria-label={`Remove ${side} picture`} title="Remove" onClick={() => edit((d) => put(d, side, ''))}>
                    ✕
                  </button>
                </div>
                <div className="acts">
                  <button type="button" aria-label={`Replace ${side} picture`} onClick={choose}>
                    Replace…
                  </button>
                </div>
              </>
            )
          : undefined}
      </DropZone>
    );
  };

  return (
    <div className="comparefield">
      <div className="slots">
        {slot('Before', before)}
        {slot('After', after)}
      </div>
      <button
        type="button"
        disabled={!from.length}
        title={from.length ? undefined : 'No card has before and after pictures'}
        aria-expanded={from.length > 1 ? listing : undefined}
        onClick={() => (from.length === 1 ? take(from[0]) : setListing(!listing))}
      >
        Use the pictures from a card
      </button>
      {listing && from.length > 1 && (
        <div className="fromcards" role="group" aria-label="Cards with pictures">
          {from.map((c) => (
            <button key={c.id} type="button" onClick={() => take(c)}>
              {cardSummary(c)}
            </button>
          ))}
        </div>
      )}
      <small>With one picture it shows as Full picture, with none as Big title.</small>
    </div>
  );
}
