/** How two pictures share a card: a button that opens one small picture of the card per layout. */
import { createContext, useContext, useEffect, useState } from 'react';
import { arrangement } from '../cards/blocks/image';
import { Popover, usePopover } from './Popover';
import { faceThumb, type FaceInput } from './thumbs';

/** The card being edited, to be drawn with each layout. */
export const PictureCardContext = createContext<FaceInput | null>(null);

// a wide card also chooses where the headline goes; a tall one has it on top
const WIDE: [string, string][] = [
  ['auto', 'Auto'],
  ['side-top', 'Side by side'],
  ['side-left', 'Side by side, left'],
  ['stacked', 'Stacked'],
];
const TALL: [string, string][] = [
  ['auto', 'Auto'],
  ['stacked', 'Stacked'],
  ['side', 'Side by side'],
];

export function PictureLayoutPicker({ value, onChange }: { value: string; onChange: (layout: string) => void }): React.JSX.Element {
  const pop = usePopover();
  const card = useContext(PictureCardContext);
  const [pics, setPics] = useState<Record<string, string>>({});
  const wide = card?.format === '16:9';
  const layouts = wide ? WIDE : TALL;

  // the context makes a new object on each render: its contents say when to draw again
  const drawn = card ? JSON.stringify(card) : '';
  useEffect(() => {
    if (!drawn) return;
    let live = true;
    const face = JSON.parse(drawn) as FaceInput;
    const all = face.format === '16:9' ? WIDE : TALL;
    // not once per letter of a headline being typed
    const handle = window.setTimeout(() => {
      void Promise.all(all.map(([v]) => faceThumb({ ...face, data: { ...face.data, imageLayout: v } }))).then((p) => live && setPics(Object.fromEntries(all.map(([v], i) => [v, p[i].url]))));
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(handle);
    };
  }, [drawn]);

  // a layout chosen in the other format is shown as what it does in this one
  const shown = wide
    ? value === 'side' && card
      ? arrangement({ ...card.data, imageLayout: 'side' }, true)?.top
        ? 'side-top'
        : 'side-left'
      : value
    : value.startsWith('side')
      ? 'side'
      : value;
  const at = layouts.find(([v]) => v === shown) ?? layouts[0];
  const tile = (v: string): React.JSX.Element => (pics[v] ? <img src={pics[v]} alt="" /> : <span className="blank" />);

  return (
    <>
      <div className="row">
        <span>Layout</span>
        <button type="button" className={`picker themepick layoutpick ${wide ? 'wide' : ''}`} aria-label={`Layout: ${at[1]}`} aria-haspopup="dialog" aria-expanded={pop.open?.id === 'layout'} onClick={(e) => pop.toggle('layout', e)}>
          {tile(at[0])}
          {at[1]}
          <i aria-hidden="true">⌄</i>
        </button>
      </div>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label="Layout" className={`themes picturelayouts ${wide ? 'wide' : ''}`} focus={pop.open.focus} onClose={pop.close}>
          {layouts.map(([v, name]) => (
            <button
              key={v}
              type="button"
              aria-label={name}
              aria-pressed={v === at[0]}
              data-autofocus={v === at[0] || undefined}
              onClick={() => {
                pop.close(true);
                // picking what is shown keeps what was chosen, in this format or the other
                if (v !== at[0]) onChange(v);
              }}
            >
              {tile(v)}
              <span>{name}</span>
            </button>
          ))}
        </Popover>
      ) : null}
    </>
  );
}
