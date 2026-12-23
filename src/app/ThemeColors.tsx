import { useEffect, useState } from 'react';
import { contrast, isHex } from '../project/color';
import type { Project } from '../project/schema';
import { deriveTheme, paletteName, THEME_PRESETS } from '../project/theme';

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

/** The five main colors, each next to the card color set it produces. */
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
  return (
    <>
      <div className="section">Five colors</div>
      {colors.map((color, i) => {
        const p = derived.palettes[paletteName(i)];
        const low = Math.min(contrast(p.muted, p.top), contrast(p.muted, p.bottom));
        return (
          <div className="maincolor" key={i}>
            <HexRow label={i === 0 ? 'Color 1 (page)' : `Color ${i + 1}`} value={color} onChange={(v) => onChange(i, v)} />
            <div
              className="sample"
              style={{ background: `linear-gradient(${p.top}, ${p.bottom})`, color: p.ink }}
              title={`Text ${contrast(p.ink, p.top).toFixed(1)}:1, muted text ${low.toFixed(1)}:1`}
            >
              <b>Text</b>
              <span style={{ color: p.muted }}>Muted</span>
              <small style={{ color: p.ink }}>
                {derived.adjusted[i] ? 'adjusted · ' : ''}
                {low.toFixed(1)}:1
              </small>
            </div>
          </div>
        );
      })}
      <small className="hint">
        Text and background shades are made from these five, always at 4.5:1 contrast or more (AA). Your colors stay as you wrote them.
      </small>
      <button type="button" className="add" onClick={onByHand} title="Keeps these shades; contrast is then up to you">
        Edit color sets by hand
      </button>
    </>
  );
}

/** A color picker plus hex box; the theme only changes once the text is a complete color. */
function HexRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="row">
      <span>{label}</span>
      <span className="color">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        <input
          type="text"
          value={draft}
          spellCheck={false}
          aria-invalid={!isHex(draft)}
          onChange={(e) => {
            setDraft(e.target.value);
            if (isHex(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
          onBlur={() => setDraft(value)}
        />
      </span>
    </label>
  );
}
