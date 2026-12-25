/** The theme picker and the five base colors. */
import { useEffect, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { fontStack } from '../engine/fonts';
import type { FaceTheme } from '../engine/types';
import { isHex } from '../project/color';
import type { Project } from '../project/schema';
import { deriveTheme, paletteName, THEME_PRESETS } from '../project/theme';
import { EyedropperIcon } from './icons';
import { Popover, usePopover } from './Popover';

/** Cards and color sets are matched by letter: the first color set is A, the next B, and so on. */
export const letterOf = (project: Project, palette: string): string =>
  String.fromCharCode(65 + Math.max(0, Object.keys(project.theme.palettes).indexOf(palette)));

export function Swatch({ palette, letter }: { palette: FaceTheme | undefined; letter: string }): React.JSX.Element {
  return (
    <span className="sw" style={palette ? { background: `linear-gradient(${palette.top}, ${palette.bottom})`, color: palette.ink } : undefined}>
      {letter}
    </span>
  );
}

/** The theme's color sets as swatches, to give one to a card. */
export function CardColors({ project, chosen, onPick }: { project: Project; chosen: string; onPick: (palette: string) => void }): React.JSX.Element {
  return (
    <div className="bigswatches" role="group" aria-label="Card color">
      {Object.entries(project.theme.palettes).map(([name, p]) => (
        <button key={name} type="button" aria-pressed={chosen === name} aria-label={`Color ${letterOf(project, name)}`} onClick={() => onPick(name)}>
          <Swatch palette={p} letter={letterOf(project, name)} />
        </button>
      ))}
    </div>
  );
}

/** "card 3", "cards 2 and 7", or nothing; numbered as in the video, hidden cards not counted. */
function cardsUsing(project: Project, palette: string): string {
  const n = project.cards.filter((c) => !c.hidden).flatMap((c, i) => (c.palette === palette ? [String(i + 1)] : []));
  if (!n.length) return '';
  if (n.length === 1) return `card ${n[0]}`;
  return `cards ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A tiny card in a theme: page, one card with "Aa", and the other three colors. */
function ThemeTile({ colors, font }: { colors: string[]; font: string }): React.JSX.Element {
  const derived = deriveTheme(colors);
  const card = derived.palettes[paletteName(1)];
  return (
    <span className="tile" style={{ background: derived.background }} aria-hidden="true">
      <span className="tilecard" style={{ background: card.top, color: card.ink, fontFamily: fontStack(font) }}>
        Aa
      </span>
      <span className="tiledots">
        {colors.slice(2).map((c, i) => (
          <b key={i} style={{ background: c }} />
        ))}
      </span>
    </span>
  );
}

export function ThemePicker({ project, onPick }: { project: Project; onPick: (preset: (typeof THEME_PRESETS)[number]) => void }): React.JSX.Element {
  const pop = usePopover();
  const current = project.theme.colors.join().toLowerCase();
  const name = THEME_PRESETS.find((p) => p.colors.join() === current && p.back === project.theme.back)?.name ?? 'Custom';
  return (
    <>
      <button type="button" className="picker themepick" aria-haspopup="dialog" aria-expanded={pop.open?.id === 'theme'} onClick={(e) => pop.toggle('theme', e)}>
        <ThemeTile colors={project.theme.colors} font={project.fonts.title} />
        {name}
        <i aria-hidden="true">⌄</i>
      </button>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label="Themes" className="themes" focus={pop.open.focus} onClose={pop.close}>
          {THEME_PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              aria-label={p.name}
              aria-pressed={p.name === name}
              data-autofocus={p.name === name || undefined}
              onClick={() => {
                pop.close(true);
                onPick(p);
              }}
            >
              <ThemeTile colors={p.colors} font={project.fonts.title} />
              <span>{p.name}</span>
            </button>
          ))}
        </Popover>
      ) : null}
    </>
  );
}

/** A hex box; the color only changes once the text is a complete color. */
export function HexInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const [draft, setDraft] = useState(value);
  // keep what is being typed; follow the value when it changes elsewhere (picker, undo, theme)
  useEffect(() => setDraft((d) => (d.toLowerCase() === value.toLowerCase() ? d : value)), [value]);
  return (
    <input
      type="text"
      className="hex"
      aria-label={label}
      value={draft}
      spellCheck={false}
      aria-invalid={!isHex(draft)}
      onChange={(e) => {
        setDraft(e.target.value);
        if (isHex(e.target.value)) onChange(e.target.value.toLowerCase());
      }}
      onBlur={() => setDraft(value)}
    />
  );
}

/** The browser's screen color picker, where it exists (not in the TypeScript DOM library yet). */
type EyeDropperCtor = new () => { open(): Promise<{ sRGBHex: string }> };
const eyeDropper = (): EyeDropperCtor | undefined => (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;

export function ColorPicker({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const Dropper = eyeDropper();
  const sample = async (): Promise<void> => {
    try {
      const r = await new Dropper!().open();
      if (isHex(r.sRGBHex)) onChange(r.sRGBHex.toLowerCase());
    } catch {
      // the user pressed Escape, or the screen could not be read
    }
  };
  return (
    <>
      <HexColorPicker color={value} onChange={onChange} />
      <div className={`pickrow ${Dropper ? '' : 'nodropper'}`}>
        {Dropper ? (
          <button type="button" title="Pick a color from the screen" aria-label="Pick a color from the screen" onClick={() => void sample()}>
            <EyedropperIcon />
          </button>
        ) : null}
        <HexInput label={`${label} hex`} value={value} onChange={onChange} />
      </div>
    </>
  );
}

/** The five base colors, one row each, named after where they show up. */
export function ThemeColors({ project, onChange }: { project: Project; onChange: (index: number, color: string) => void }): React.JSX.Element {
  const colors = project.theme.colors;
  const pop = usePopover();
  return (
    <>
      {colors.map((color, i) => {
        const set = paletteName(i);
        const used = cardsUsing(project, set);
        const unused = project.cards.some((c) => c.palette === set) ? 'Only on hidden cards' : 'Not on any card';
        // with a wallpaper the first color is a card color only
        const behind = i === 0 && !project.wallpaper;
        const title = behind ? 'Video background' : used ? capital(used) : unused;
        const id = `color${i}`;
        const open = pop.open?.id === id;
        return (
          <div className={`coloritem ${open ? 'open' : ''}`} key={i}>
            {/* the swatch and the names are one button: a bigger target than the swatch alone */}
            <button
              type="button"
              className="colorname"
              title="Choose color"
              aria-label={`Choose color ${letterOf(project, set)}: ${title}`}
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={(e) => pop.toggle(id, e)}
            >
              <span className="sw" style={{ background: color, color: project.theme.palettes[set]?.ink }}>
                {letterOf(project, set)}
              </span>
              <span className="names">
                <b>{title}</b>
                {behind && used ? <small>Also {used}</small> : null}
              </span>
            </button>
            <HexInput label={`Color ${letterOf(project, set)} hex`} value={color} onChange={(v) => onChange(i, v)} />
            {open ? (
              <Popover anchor={pop.open!.anchor} label={`Color ${letterOf(project, set)}`} className="colorpop" focus={pop.open!.focus} onClose={pop.close}>
                <ColorPicker label={`Picker ${letterOf(project, set)}`} value={color} onChange={(v) => onChange(i, v)} />
              </Popover>
            ) : null}
          </div>
        );
      })}
      <small className="hint">Click a color to change it. Text and background shades are automatic (AA).</small>
    </>
  );
}
