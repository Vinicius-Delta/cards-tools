/** Title font, body font and text size. */
import { FONT_FAMILIES, FONT_PAIRS, fontStack, type Fonts, type TypeSize } from '../engine/fonts';
import { Segmented } from './Fields';
import { Popover, usePopover } from './Popover';

const FAMILIES = Object.keys(FONT_FAMILIES);

function Item({ on, onPick, children }: { on: boolean; onPick: () => void; children: React.ReactNode }): React.JSX.Element {
  return (
    <button type="button" className="fontitem" aria-pressed={on} data-autofocus={on || undefined} onClick={onPick}>
      {children}
      <i aria-hidden="true">{on ? '✓' : ''}</i>
    </button>
  );
}

export function FontPicker({ fonts, onChange }: { fonts: Fonts; onChange: (fonts: Fonts) => void }): React.JSX.Element {
  const pop = usePopover();
  const row = (slot: 'title' | 'body', label: string): React.JSX.Element => {
    const open = pop.open?.id === slot;
    const pick = (next: Partial<Fonts>): void => {
      pop.close(true);
      onChange({ ...fonts, ...next });
    };
    return (
      <div className="row">
        <span>{label}</span>
        <button type="button" className="picker" aria-label={`${label}: ${fonts[slot]}`} aria-haspopup="dialog" aria-expanded={open} onClick={(e) => pop.toggle(slot, e)}>
          <span style={{ fontFamily: fontStack(fonts[slot]) }}>{fonts[slot]}</span>
          <i aria-hidden="true">⌄</i>
        </button>
        {open ? (
          <Popover anchor={pop.open!.anchor} label={label} className="fontmenu" focus={pop.open!.focus} onClose={pop.close}>
            <div
              onKeyDown={(e) => {
                const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                if (!d) return;
                e.preventDefault();
                const all = [...e.currentTarget.querySelectorAll('button')];
                all[(all.indexOf(document.activeElement as HTMLButtonElement) + d + all.length) % all.length]?.focus();
              }}
            >
              {slot === 'title' ? (
                <>
                  <h5>Suggested pairs</h5>
                  {FONT_PAIRS.map((p) => (
                    <Item key={p.title} on={fonts.title === p.title && fonts.body === p.body} onPick={() => pick(p)}>
                      <span className="pair">
                        <b style={{ fontFamily: fontStack(p.title) }}>{p.title}</b>
                        <small style={{ fontFamily: fontStack(p.body) }}>with {p.body}</small>
                      </span>
                    </Item>
                  ))}
                  <h5>All fonts</h5>
                </>
              ) : null}
              {FAMILIES.map((name) => (
                <Item key={name} on={fonts[slot] === name} onPick={() => pick({ [slot]: name })}>
                  <span style={{ fontFamily: fontStack(name) }}>{name}</span>
                </Item>
              ))}
            </div>
          </Popover>
        ) : null}
      </div>
    );
  };
  return (
    <>
      {row('title', 'Title font')}
      {row('body', 'Body font')}
      <div className="row">
        <span>Size</span>
        <Segmented label="Text size" options={['S', 'M', 'L']} value={fonts.size} onChange={(v) => onChange({ ...fonts, size: v as TypeSize })} />
      </div>
    </>
  );
}
