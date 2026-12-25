/** The theme picker and the five base colors. */
import { useContext, useEffect, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { fontStack } from '../engine/fonts';
import type { FaceTheme } from '../engine/types';
import { isHex } from '../project/color';
import { applyColors, type Project } from '../project/schema';
import { freeName, lookOf, NAME_LIMIT, sameLook, type CustomTheme } from '../project/themes';
import { deriveTheme, paletteName, THEME_PRESETS } from '../project/theme';
import { FieldContext } from './Fields';
import { EyedropperIcon } from './icons';
import type { Edit } from './Panels';
import { Popover, usePopover } from './Popover';
import type { ThemeLibrary } from './useThemes';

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

/**
 * The color of the opening or of the closing: "Auto" keeps the theme's look, a color set paints the
 * page and its words while that end shows. `off`: why a color would not be seen.
 */
export function EndColors({ project, end, off, onPick }: { project: Project; end: 'opening' | 'closing'; off?: string; onPick: (palette: string | undefined) => void }): React.JSX.Element {
  const chosen = project[end === 'opening' ? 'intro' : 'outro'].palette;
  return (
    <>
      <div className={`bigswatches ends${off ? ' off' : ''}`} role="group" aria-label="Color">
        <button type="button" disabled={!!off} aria-pressed={!chosen} aria-label="Auto" onClick={() => onPick(undefined)}>
          <span className="sw auto" style={{ background: project.theme.background }}>
            Auto
          </span>
        </button>
        {Object.entries(project.theme.palettes).map(([name, p]) => (
          <button key={name} type="button" disabled={!!off} aria-pressed={chosen === name} aria-label={`Color ${letterOf(project, name)}`} onClick={() => onPick(name)}>
            <Swatch palette={p} letter={letterOf(project, name)} />
          </button>
        ))}
      </div>
      <small className="hint">{off ?? `Only for the ${end}. Auto follows the theme.`}</small>
    </>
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

/** A tiny card in a theme: page (or wallpaper), one card with "Aa", and the other three colors. */
function ThemeTile({ colors, font, wall }: { colors: string[]; font: string; wall?: string }): React.JSX.Element {
  const derived = deriveTheme(colors);
  const card = derived.palettes[paletteName(1)];
  return (
    <span className="tile" style={{ background: wall ? `url("${wall}") center / cover` : derived.background }} aria-hidden="true">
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

/**
 * The theme selector: the user's own themes (saved from the panel as it is, renamed, updated and
 * deleted in place) above the presets.
 */
export function ThemePicker({ project, edit, library }: { project: Project; edit: Edit; library: ThemeLibrary }): React.JSX.Element {
  const pop = usePopover();
  const { urlOf } = useContext(FieldContext);
  const own = library.themes.find((t) => t.id === project.themeId);
  const changed = !!own && !sameLook(lookOf(project), own);
  const current = project.theme.colors.join().toLowerCase();
  const preset = own ? undefined : THEME_PRESETS.find((p) => p.colors.join() === current && p.back === project.theme.back)?.name;
  const name = own?.name ?? preset ?? 'Custom';
  /** The theme whose name is being typed over, and the name box of a new one (where it hangs). */
  const [renaming, setRenaming] = useState<string | null>(null);
  const [naming, setNaming] = useState<{ top: number; left: number; name: string } | null>(null);
  const open = !!pop.open;
  useEffect(() => {
    if (open) return;
    setRenaming(null);
    setNaming(null);
  }, [open]);

  const apply = (theme: CustomTheme): void => edit((d) => library.apply(d, theme));
  const save = (given: string): void => {
    const theme = library.add(given, project);
    edit((d) => {
      d.themeId = theme.id;
    });
    setNaming(null);
  };
  const askName = (e: React.MouseEvent<HTMLElement>): void => {
    const card = e.currentTarget.parentElement!;
    const width = card.parentElement!.clientWidth;
    setNaming({
      top: card.offsetTop + card.offsetHeight + 8,
      left: Math.max(8, Math.min(width - 244, card.offsetLeft + card.offsetWidth / 2 - 118)),
      name: freeName(own ? own.name : 'My theme', library.themes),
    });
  };

  return (
    <>
      <button type="button" className="picker themepick" aria-haspopup="dialog" aria-expanded={pop.open?.id === 'theme'} onClick={(e) => pop.toggle('theme', e)}>
        <ThemeTile colors={project.theme.colors} font={project.fonts.title} wall={project.wallpaper && urlOf(project.wallpaper.image)} />
        <span className="themename">
          {name}
          {changed ? <em> · changed</em> : null}
        </span>
        <i aria-hidden="true">⌄</i>
      </button>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label="Themes" className="themes looks" focus={pop.open.focus} onClose={pop.close}>
          <div className="looksgrid">
            <h5>Your themes</h5>
            {library.themes.map((t) => (
              <div className="own" key={t.id}>
                <button
                  type="button"
                  className="look"
                  aria-label={`${t.name}. F2 renames it.`}
                  aria-pressed={t.id === own?.id}
                  data-autofocus={t.id === own?.id || undefined}
                  onClick={() => {
                    pop.close(true);
                    apply(t);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'F2') setRenaming(t.id);
                    if (e.key === 'Delete') library.remove(t.id);
                  }}
                >
                  <ThemeTile colors={t.colors} font={t.fonts.title} wall={t.wallpaper && library.urlOf(t.wallpaper.image)} />
                </button>
                {changed && t.id === own?.id ? (
                  <span className="changes">
                    <button type="button" className="primary" title={`Save the changes into ${t.name}`} onClick={() => library.update(t.id, project)}>
                      Update
                    </button>
                    <button type="button" title={`Go back to ${t.name} as saved`} onClick={() => apply(t)}>
                      Revert
                    </button>
                  </span>
                ) : null}
                <button type="button" className="drop" aria-label={`Delete ${t.name}`} title="Delete theme" onClick={() => library.remove(t.id)}>
                  ✕
                </button>
                {renaming === t.id ? (
                  <span className="renaming">
                    <input
                      autoFocus
                      type="text"
                      aria-label="Theme name"
                      defaultValue={t.name}
                      maxLength={NAME_LIMIT}
                      spellCheck={false}
                      onFocus={(e) => e.currentTarget.select()}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== 'Escape') return;
                        // Escape leaves the name, not the list of themes
                        e.stopPropagation();
                        e.preventDefault();
                        if (e.key === 'Enter') library.rename(t.id, e.currentTarget.value);
                        setRenaming(null);
                      }}
                      onBlur={(e) => {
                        library.rename(t.id, e.currentTarget.value);
                        setRenaming(null);
                      }}
                    />
                    <span className="looktip">Enter saves · Esc cancels</span>
                  </span>
                ) : (
                  <span className="ownname" onDoubleClick={() => setRenaming(t.id)}>
                    <b>{t.name}</b>
                    <span className="looktip">Double-click to rename</span>
                  </span>
                )}
              </div>
            ))}
            <div className="own">
              <button type="button" className="savenew" aria-label="Save the current look as a new theme" aria-expanded={!!naming} onClick={askName}>
                <span className="tile">+</span>
                <span>Save new</span>
              </button>
            </div>
            {naming ? (
              <form
                className="namebox"
                style={{ top: naming.top, left: naming.left }}
                onSubmit={(e) => {
                  e.preventDefault();
                  save(naming.name);
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return;
                  e.stopPropagation();
                  setNaming(null);
                }}
              >
                <label>
                  Theme name
                  <input autoFocus type="text" value={naming.name} maxLength={NAME_LIMIT} spellCheck={false} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setNaming({ ...naming, name: e.target.value })} />
                </label>
                <span>
                  <button type="button" onClick={() => setNaming(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="primary">
                    Save
                  </button>
                </span>
              </form>
            ) : null}
            <h5>Presets</h5>
            {THEME_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                aria-label={p.name}
                aria-pressed={p.name === preset}
                data-autofocus={p.name === preset || undefined}
                onClick={() => {
                  pop.close(true);
                  edit((d) => {
                    applyColors(d, p.colors, p.back);
                    d.fonts = { ...d.fonts, ...p.fonts };
                    delete d.themeId;
                  });
                }}
              >
                <ThemeTile colors={p.colors} font={project.fonts.title} />
                <span>{p.name}</span>
              </button>
            ))}
          </div>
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
