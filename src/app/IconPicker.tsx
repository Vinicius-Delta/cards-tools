/** The icon of one tile of an Icon grid: a button that opens the ready ones and takes a picture. */
import { useContext, useRef } from 'react';
import { ICON_NAMES, ICONS } from '../cards/icons';
import { FieldContext } from './Fields';
import { Popover, usePopover } from './Popover';

const Art = ({ name, size = 18 }: { name: string; size?: number }): React.JSX.Element => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

export function IconPicker({
  label,
  icon,
  image,
  onChange,
}: {
  label: string;
  icon: string;
  /** An asset of the project, which stands for the icon. */
  image: string;
  onChange: (icon: string, image: string) => void;
}): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const pop = usePopover();
  const file = useRef<HTMLInputElement>(null);
  // the row can change while a picture is being read
  const latest = useRef(onChange);
  latest.current = onChange;
  const url = image ? ctx.urlOf(image) : undefined;
  const now = image ? 'your picture' : icon || 'none';
  return (
    <>
      <button
        type="button"
        className={`iconpick${url || ICONS[icon] ? '' : ' none'}`}
        aria-label={`${label}: ${now}`}
        title={`Icon: ${now}`}
        aria-haspopup="dialog"
        aria-expanded={!!pop.open}
        onClick={(e) => pop.toggle('icon', e)}
      >
        {url ? <img src={url} alt="" /> : ICONS[icon] ? <Art name={icon} /> : '+'}
      </button>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label="Icon" className="icons" focus={pop.open.focus} onClose={pop.close}>
          <b>Icon</b>
          <div className="icongrid">
            {ICON_NAMES.map((name) => (
              <button
                key={name}
                type="button"
                aria-label={name}
                title={name}
                aria-pressed={!image && icon === name}
                onClick={() => {
                  onChange(name, '');
                  pop.close(true);
                }}
              >
                <Art name={name} />
              </button>
            ))}
          </div>
          <button type="button" className={`upload${image ? ' on' : ''}`} onClick={() => file.current?.click()}>
            {url ? <img src={url} alt="" /> : null}
            {image ? 'Replace image…' : 'Upload image…'}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif"
            hidden
            onChange={async (e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (!picked) return;
              latest.current('', await ctx.addImage(picked));
              pop.close(true);
            }}
          />
          <button
            type="button"
            aria-pressed={!image && !icon}
            onClick={() => {
              onChange('', '');
              pop.close(true);
            }}
          >
            No icon
          </button>
        </Popover>
      ) : null}
    </>
  );
}
