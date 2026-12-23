import { useState } from 'react';
import type { FaceTheme } from '../engine/types';
import { contrast } from '../project/color';
import type { Project } from '../project/schema';
import { deriveTheme, paletteName, THEME_PRESETS } from '../project/theme';
import { ColorRow } from './Fields';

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

/** "card 3", "cards 2 and 7", or nothing. */
function cardsUsing(project: Project, palette: string): string {
  const n = project.cards.flatMap((c, i) => (c.palette === palette ? [String(i + 1)] : []));
  if (!n.length) return '';
  if (n.length === 1) return `card ${n[0]}`;
  return `cards ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function ThemePresets({ project, onPick }: { project: Project; onPick: (colors: string[]) => void }): React.JSX.Element {
  const current = project.theme.colors?.join().toLowerCase();
  return (
    <div className="presets">
      {THEME_PRESETS.map((p) => (
        <button key={p.name} type="button" aria-pressed={current === p.colors.join()} onClick={() => onPick(p.colors)}>
          <span className="dots">
            {p.colors.map((c, i) => (
              <i key={i} style={{ background: c }} />
            ))}
          </span>
          {p.name}
        </button>
      ))}
    </div>
  );
}

function ColorItem({
  swatch,
  title,
  sub,
  open,
  onToggle,
  children,
}: {
  swatch: React.ReactNode;
  title: string;
  sub?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="coloritem">
      <button type="button" className="colorhead" aria-expanded={open} onClick={onToggle}>
        {swatch}
        <span>
          <b>{title}</b>
          {sub ? <small>{sub}</small> : null}
        </span>
        <i aria-hidden="true">›</i>
      </button>
      {open ? <div className="colorbody">{children}</div> : null}
    </div>
  );
}

/** The five main colors, one row each, named after where they show up. */
export function ThemeColors({
  project,
  onChange,
  onByHand,
}: {
  project: Project;
  onChange: (index: number, color: string) => void;
  onByHand: () => void;
}): React.JSX.Element {
  const colors = project.theme.colors!;
  const derived = deriveTheme(colors);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      {colors.map((color, i) => {
        const name = paletteName(i);
        const p = derived.palettes[name];
        const low = Math.min(contrast(p.muted, p.top), contrast(p.muted, p.bottom));
        const used = cardsUsing(project, name);
        return (
          <ColorItem
            key={i}
            swatch={<Swatch palette={p} letter={letterOf(project, name)} />}
            title={i === 0 ? 'Video background' : used ? capital(used) : 'Not on any card'}
            sub={i === 0 && used ? `Also ${used}` : undefined}
            open={open === i}
            onToggle={() => setOpen(open === i ? null : i)}
          >
            <ColorRow label="Color" value={color} onChange={(v) => onChange(i, v)} />
            <div className="sample" style={{ background: `linear-gradient(${p.top}, ${p.bottom})`, color: p.ink }} title={`Text ${contrast(p.ink, p.top).toFixed(1)}:1`}>
              <b>Text</b>
              <span style={{ color: p.muted }}>Muted</span>
              <small style={{ color: p.ink }}>
                {derived.adjusted[i] ? 'adjusted · ' : ''}
                contrast {low.toFixed(1)}:1
              </small>
            </div>
          </ColorItem>
        );
      })}
      <small className="hint">Text shades are made for you, always readable (AA).</small>
      <button type="button" className="link" onClick={onByHand} title="Keeps these shades; contrast is then up to you">
        Edit color sets by hand
      </button>
    </>
  );
}

const PALETTE_FIELDS: { key: 'top' | 'bottom' | 'ink' | 'muted'; label: string }[] = [
  { key: 'top', label: 'Top' },
  { key: 'bottom', label: 'Bottom' },
  { key: 'ink', label: 'Text' },
  { key: 'muted', label: 'Muted text' },
];

/** Color sets edited by hand (projects without the five main colors). */
export function HandColors({ project, edit }: { project: Project; edit: (produce: (draft: Project) => void, key?: string) => void }): React.JSX.Element {
  const names = Object.keys(project.theme.palettes);
  // rows are tracked by position, so a rename does not close the one being edited
  const [open, setOpen] = useState<number | null>(null);
  const toggle = (i: number) => () => setOpen(open === i ? null : i);
  const add = (): void =>
    edit((d) => {
      let i = names.length + 1;
      while (`palette ${i}` in d.theme.palettes) i++;
      d.theme.palettes[`palette ${i}`] = { ...d.theme.palettes[names[0]] };
    });
  const rename = (from: string, to: string): void => {
    const name = to.trim();
    if (!name || name === from || name in project.theme.palettes) return;
    edit((d) => {
      d.theme.palettes = Object.fromEntries(Object.entries(d.theme.palettes).map(([k, v]) => [k === from ? name : k, v]));
      for (const c of d.cards) if (c.palette === from) c.palette = name;
    });
  };
  const remove = (n: string): void => {
    setOpen(null);
    edit((d) => {
      const rest = Object.keys(d.theme.palettes).filter((k) => k !== n);
      if (!rest.length) return;
      delete d.theme.palettes[n];
      for (const c of d.cards) if (c.palette === n) c.palette = rest[0];
    });
  };
  return (
    <>
      <ColorItem
        swatch={<span className="sw" style={{ background: project.theme.background }} />}
        title="Video background"
        open={open === -1}
        onToggle={toggle(-1)}
      >
        <ColorRow label="Color" value={project.theme.background} onChange={(v) => edit((d) => (d.theme.background = v), 'bg')} />
        <small className="hint">Header and caption text switch to light on a dark background.</small>
      </ColorItem>
      {names.map((n, i) => {
        const p = project.theme.palettes[n];
        const used = cardsUsing(project, n);
        return (
          <ColorItem key={i} swatch={<Swatch palette={p} letter={letterOf(project, n)} />} title={used ? capital(used) : 'Not on any card'} sub={n} open={open === i} onToggle={toggle(i)}>
            <label className="row">
              <span>Name</span>
              <PaletteName key={n} name={n} onCommit={(to) => rename(n, to)} />
            </label>
            {PALETTE_FIELDS.map((f) => (
              <ColorRow key={f.key} label={f.label} value={p[f.key]} onChange={(v) => edit((d) => (d.theme.palettes[n][f.key] = v), `pal:${n}:${f.key}`)} />
            ))}
            <button type="button" className="link" title="Its cards move to the first color set" disabled={names.length < 2} onClick={() => remove(n)}>
              Delete this color set
            </button>
          </ColorItem>
        );
      })}
      <button type="button" className="add" onClick={add}>
        + Add color set
      </button>
    </>
  );
}

/** Rename input that applies on blur/Enter so keys do not change mid-typing. */
function PaletteName({ name, onCommit }: { name: string; onCommit: (v: string) => void }): React.JSX.Element {
  const [v, setV] = useState(name);
  return (
    <input
      type="text"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => (v === name ? undefined : onCommit(v))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setV(name);
      }}
    />
  );
}
