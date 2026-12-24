/** The cover's middle color: one of the five theme colors, or any hex. */
import { createContext, useContext } from 'react';
import { contrast } from '../project/color';
import { middleColor } from '../project/middle';
import { Popover, usePopover } from './Popover';
import { ColorPicker, HexInput } from './ThemeColors';

/** The theme's five colors and which of them the card is. */
export const CardColorContext = createContext<{ colors: string[]; card: number }>({ colors: [], card: 0 });

export function MiddleColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string, coalesceKey?: string) => void }): React.JSX.Element | null {
  const { colors, card } = useContext(CardColorContext);
  const pop = usePopover();
  if (colors.length < 5) return null;
  const now = middleColor(colors, card, value);
  const custom = now.kind === 'hex';
  return (
    <>
      <div className="row middle">
        <span>{label}</span>
        <div className="middleset" role="group" aria-label={label}>
          {colors.map((color, i) => {
            const letter = 'ABCDE'[i];
            return (
              <button
                key={letter}
                type="button"
                className="mid"
                aria-label={`Color ${letter}`}
                aria-pressed={!custom && now.letter === letter}
                style={{ background: color, color: contrast(color, '#111111') > contrast(color, '#ffffff') ? '#111111' : '#ffffff' }}
                onClick={() => onChange(letter)}
              >
                {letter}
              </button>
            );
          })}
          <button
            type="button"
            className="mid own"
            title="Any color"
            aria-label="Choose any color"
            aria-haspopup="dialog"
            aria-expanded={pop.open?.id === 'middle'}
            aria-pressed={custom}
            style={custom ? { background: now.hex } : undefined}
            onClick={(e) => pop.toggle('middle', e)}
          >
            {custom ? '' : '+'}
          </button>
          <span className={`middlehex ${custom ? '' : 'auto'}`}>
            <HexInput label={`${label} hex`} value={now.hex} onChange={(v) => onChange(v, 'middle')} />
          </span>
        </div>
      </div>
      <small className="hint">
        {now.kind === 'auto' ? 'Picked for this theme.' : now.kind === 'letter' ? 'Follows the theme.' : 'Stays when the theme changes.'}
        {now.kind === 'auto' ? null : (
          <button type="button" className="link" onClick={() => onChange('')}>
            Auto
          </button>
        )}
      </small>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label={label} className="colorpop" focus={pop.open.focus} onClose={pop.close}>
          <ColorPicker label={label} value={now.hex} onChange={(v) => onChange(v, 'middle')} />
        </Popover>
      ) : null}
    </>
  );
}
